// A tiny VST3 host for tests (tests/test_vst.mjs): loads a .vst3 like a DAW, runs raw float32 stereo audio through it
// block by block and writes what comes out.
// Usage: vitrium_testhost <plugin.vst3> <rate> <block> <in.f32> <out.f32> [waitMs] [bypass] [offline]
// Prints: linked=<0|1> blocks=<n> avgUs=<..> maxUs=<..>
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <cstdio>
#include <vector>
#include <string>
#include <algorithm>

#include "public.sdk/source/vst/hosting/hostclasses.h"
#include "public.sdk/source/vst/hosting/module.h"
#include "public.sdk/source/vst/hosting/parameterchanges.h"
#include "public.sdk/source/vst/hosting/plugprovider.h"
#include "public.sdk/source/vst/hosting/processdata.h"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivstcomponent.h"

using namespace Steinberg;
using namespace Steinberg::Vst;

int main (int argc, char** argv)
{
	if (argc < 6) { fprintf (stderr, "usage: vitrium_testhost plugin.vst3 rate block in.f32 out.f32 [waitMs] [bypass] [offline]\n"); return 1; }
	const double rate = atof (argv[2]);
	const int block = atoi (argv[3]), waitMs = argc > 6 ? atoi (argv[6]) : 800;
	const bool bypass = argc > 7 && atoi (argv[7]) != 0, offline = argc > 8 && atoi (argv[8]) != 0;

	FILE* f = fopen (argv[4], "rb");
	if (!f) { fprintf (stderr, "no input file\n"); return 1; }
	std::vector<float> x;
	{ float buf[4096]; size_t k; while ((k = fread (buf, sizeof (float), 4096, f)) > 0) x.insert (x.end (), buf, buf + k); }
	fclose (f);
	const int frames = (int)(x.size () / 2);
	std::vector<float> y (x.size ());

	std::string err;
	auto module = VST3::Hosting::Module::create (argv[1], err);
	if (!module) { fprintf (stderr, "load failed: %s\n", err.c_str ()); return 2; }
	HostApplication host;
	PluginContextFactory::instance ().setPluginContext (static_cast<IHostApplication*> (&host));
	IPtr<PlugProvider> provider;
	for (auto& ci : module->getFactory ().classInfos ())
		if (ci.category () == kVstAudioEffectClass) { provider = owned (new PlugProvider (module->getFactory (), ci, true)); break; }
	if (!provider || !provider->initialize ()) { fprintf (stderr, "no effect class\n"); return 3; }
	auto comp = provider->getComponentPtr ();
	FUnknownPtr<IAudioProcessor> proc (comp);
	if (!proc) { fprintf (stderr, "no IAudioProcessor\n"); return 3; }

	ProcessSetup setup {offline ? kOffline : kRealtime, kSample32, block, rate};
	SpeakerArrangement st = SpeakerArr::kStereo;
	proc->setBusArrangements (&st, 1, &st, 1);
	if (proc->setupProcessing (setup) != kResultOk) { fprintf (stderr, "setupProcessing failed\n"); return 4; }
	comp->activateBus (kAudio, kInput, 0, true);
	comp->activateBus (kAudio, kOutput, 0, true);
	comp->setActive (true);
	Sleep (waitMs);  // the app's bridge looks for new instances every 200 ms
	proc->setProcessing (true);

	HostProcessData data;
	data.prepare (*comp, block, kSample32);
	data.processMode = setup.processMode;
	ParameterChanges inCh (4), outCh (4);
	data.inputParameterChanges = &inCh;
	data.outputParameterChanges = &outCh;

	int linked = -1, blocks = 0;
	double sum = 0, worst = 0;
	LARGE_INTEGER fq; QueryPerformanceFrequency (&fq);
	for (int at = 0; at < frames; at += block) {
		const int n = std::min (block, frames - at);
		data.numSamples = n;
		inCh.clearQueue ();
		outCh.clearQueue ();
		if (at == 0 && bypass) { int32 idx = 0; if (auto* q = inCh.addParameterData (0, idx)) q->addPoint (0, 1.0, idx); }
		for (int i = 0; i < n; i++) { data.inputs[0].channelBuffers32[0][i] = x[2 * (at + i)]; data.inputs[0].channelBuffers32[1][i] = x[2 * (at + i) + 1]; }
		LARGE_INTEGER t0, t1; QueryPerformanceCounter (&t0);
		proc->process (data);
		QueryPerformanceCounter (&t1);
		const double us = 1e6 * (t1.QuadPart - t0.QuadPart) / fq.QuadPart;
		if (at > 4 * block) { sum += us; worst = std::max (worst, us); blocks++; }
		for (int i = 0; i < n; i++) { y[2 * (at + i)] = data.outputs[0].channelBuffers32[0][i]; y[2 * (at + i) + 1] = data.outputs[0].channelBuffers32[1][i]; }
		for (int32 p = 0; p < outCh.getParameterCount (); p++) {
			auto* q = outCh.getParameterData (p);
			ParamValue v; int32 off;
			if (q && q->getParameterId () == 1 && q->getPoint (q->getPointCount () - 1, off, v) == kResultTrue) linked = v > 0.5 ? 1 : 0;
		}
	}
	proc->setProcessing (false);
	comp->setActive (false);
	data.unprepare ();
	provider = nullptr;
	PluginContextFactory::instance ().setPluginContext (nullptr);

	f = fopen (argv[5], "wb");
	if (!f) return 5;
	fwrite (y.data (), sizeof (float), y.size (), f);
	fclose (f);
	printf ("linked=%d blocks=%d avgUs=%.1f maxUs=%.1f\n", linked < 0 ? 0 : linked, blocks, blocks ? sum / blocks : 0.0, worst);
	return 0;
}
