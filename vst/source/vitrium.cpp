// Vitrium as a VST3 effect. A thin bridge: each block goes, inside this process() call, to the running Vitrium app
// (live/plugin_bridge.mjs), which plays it through the same chain as its own window and hands it back. So the plugin
// sounds exactly like Vitrium and follows its window; no added latency. Without Vitrium the guitar passes through dry
// (the "Vitrium" parameter shows whether the app is connected).
// Copyright (C) 2026 the Vitrium authors. GNU GPL v3 or later (see LICENSE). VST is a trademark of Steinberg.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <algorithm>
#include <cstring>
#include <string>

#include "bridge.h"
#include "pluginterfaces/base/ibstream.h"
#include "pluginterfaces/vst/ivstparameterchanges.h"
#include "pluginterfaces/vst/vsttypes.h"
#include "public.sdk/source/main/pluginfactory.h"
#include "public.sdk/source/vst/vstsinglecomponenteffect.h"

using namespace Steinberg;
using namespace Steinberg::Vst;

namespace vitrium {

enum : ParamID { kBypassId = 0, kLinkId = 1 };

class Bridge {  // our end of the shared memory
public:
	~Bridge () { close (); }
	bool open (double rate, int maxBlock)
	{
		close ();
		wchar_t nm[128] = L"Local\\VitriumBridge1";
		GetEnvironmentVariableW (L"VITRIUM_BRIDGE", nm, 128);
		name = nm;
		dirMap = CreateFileMappingW (INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0, kDirBytes, name.c_str ());
		if (!dirMap) return false;
		dir = (uint8_t*)MapViewOfFile (dirMap, FILE_MAP_ALL_ACCESS, 0, 0, kDirBytes);
		if (!dir) { close (); return false; }
		auto* slots = (Slot*)(dir + 64);
		for (int i = 0; i < kMaxSlots && slot < 0; i++)
			if (InterlockedCompareExchange (&slots[i].state, 2, 0) == 0) slot = i;
		if (slot < 0) { close (); return false; }  // 32 instances already
		Slot& s = slots[slot];
		s.pid = (long)GetCurrentProcessId ();
		s.rate = (long)(rate + 0.5);
		s.maxBlock = maxBlock;
		gen = InterlockedIncrement (&s.gen);
		InterlockedExchange (&s.state, 1);  // the engine starts a worker for us now
		std::wstring base = name + L"." + std::to_wstring (slot);
		memMap = CreateFileMappingW (INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0, kSlotBytes, base.c_str ());
		if (memMap) mem = (uint8_t*)MapViewOfFile (memMap, FILE_MAP_ALL_ACCESS, 0, 0, kSlotBytes);
		go = CreateEventW (nullptr, FALSE, FALSE, (base + L".go").c_str ());
		done = CreateEventW (nullptr, FALSE, FALSE, (base + L".done").c_str ());
		if (!mem || !go || !done) { close (); return false; }
		return true;
	}
	void close ()
	{
		if (dir && slot >= 0) InterlockedExchange (&((Slot*)(dir + 64))[slot].state, 0);
		slot = -1;
		if (go) CloseHandle (go), go = nullptr;
		if (done) CloseHandle (done), done = nullptr;
		if (mem) UnmapViewOfFile (mem), mem = nullptr;
		if (memMap) CloseHandle (memMap), memMap = nullptr;
		if (dir) UnmapViewOfFile (dir), dir = nullptr;
		if (dirMap) CloseHandle (dirMap), dirMap = nullptr;
	}
	bool linked ()  // the app runs (its heartbeat moved within a second) and serves our slot
	{
		if (!dir || slot < 0) return false;
		auto* h = (DirHeader*)dir;
		auto now = GetTickCount64 ();
		if (h->heartbeat != lastBeat) { lastBeat = h->heartbeat; beatAt = now; }
		return h->magic == (long)kMagic && now - beatAt < 1000 && ((Slot*)(dir + 64))[slot].served == gen;
	}
	// one piece (n <= kMaxN): in/out are interleaved stereo; false = no answer in time (the caller plays dry)
	bool run (const float* in, float* out, int n, DWORD waitMs)
	{
		auto* hd = (SlotHeader*)mem;
		WaitForSingleObject (done, 0);  // drop a late answer to an earlier block
		memcpy (mem + kSlotHdr, in, sizeof (float) * 2 * n);
		hd->frames = n;
		long s = ++seq;
		InterlockedExchange (&hd->seq, s);
		SetEvent (go);
		auto until = GetTickCount64 () + waitMs;
		for (;;) {
			auto left = (long long)(until - GetTickCount64 ());
			if (WaitForSingleObject (done, (DWORD)std::max (0LL, left)) != WAIT_OBJECT_0) return false;
			if (hd->done == s) break;  // else: an old answer, wait on
		}
		memcpy (out, mem + kSlotHdr + 8 * kMaxN, sizeof (float) * 2 * n);
		return true;
	}

private:
	std::wstring name;
	HANDLE dirMap = nullptr, memMap = nullptr, go = nullptr, done = nullptr;
	uint8_t *dir = nullptr, *mem = nullptr;
	int slot = -1;
	long gen = 0, seq = 0, lastBeat = -1;
	unsigned long long beatAt = 0;
};

class Plugin : public SingleComponentEffect
{
public:
	static FUnknown* createInstance (void*) { return (IAudioProcessor*)new Plugin; }

	tresult PLUGIN_API initialize (FUnknown* context) SMTG_OVERRIDE
	{
		tresult r = SingleComponentEffect::initialize (context);
		if (r != kResultOk) return r;
		addAudioInput (STR16 ("Stereo In"), SpeakerArr::kStereo);
		addAudioOutput (STR16 ("Stereo Out"), SpeakerArr::kStereo);
		parameters.addParameter (STR16 ("Bypass"), nullptr, 1, 0, ParameterInfo::kCanAutomate | ParameterInfo::kIsBypass, kBypassId);
		parameters.addParameter (STR16 ("Vitrium"), nullptr, 1, 0, ParameterInfo::kIsReadOnly, kLinkId);  // 1 = the app is connected
		return kResultOk;
	}
	tresult PLUGIN_API setBusArrangements (SpeakerArrangement* inputs, int32 numIns, SpeakerArrangement* outputs, int32 numOuts) SMTG_OVERRIDE
	{
		if (numIns != 1 || numOuts != 1) return kResultFalse;
		int ci = SpeakerArr::getChannelCount (inputs[0]), co = SpeakerArr::getChannelCount (outputs[0]);
		if ((ci != 1 && ci != 2) || (co != 1 && co != 2)) return kResultFalse;  // mono or stereo in and out
		return SingleComponentEffect::setBusArrangements (inputs, numIns, outputs, numOuts);
	}
	tresult PLUGIN_API canProcessSampleSize (int32 size) SMTG_OVERRIDE { return size == kSample32 ? kResultTrue : kResultFalse; }
	uint32 PLUGIN_API getLatencySamples () SMTG_OVERRIDE { return 0; }
	uint32 PLUGIN_API getTailSamples () SMTG_OVERRIDE { return (uint32)(5 * processSetup.sampleRate); }  // reverb / delay tails
	tresult PLUGIN_API setActive (TBool state) SMTG_OVERRIDE
	{
		if (state) bridge.open (processSetup.sampleRate, processSetup.maxSamplesPerBlock);
		else bridge.close ();
		return SingleComponentEffect::setActive (state);
	}
	tresult PLUGIN_API terminate () SMTG_OVERRIDE { bridge.close (); return SingleComponentEffect::terminate (); }

	tresult PLUGIN_API process (ProcessData& data) SMTG_OVERRIDE
	{
		if (IParameterChanges* pc = data.inputParameterChanges)
			for (int32 i = 0; i < pc->getParameterCount (); i++) {
				IParamValueQueue* q = pc->getParameterData (i);
				ParamValue v; int32 off;
				if (q && q->getParameterId () == kBypassId && q->getPoint (q->getPointCount () - 1, off, v) == kResultTrue) bypass = v > 0.5;
			}
		bool link = bridge.linked ();
		if (link != shownLink && data.outputParameterChanges) { // tell the host's generic window
			int32 idx = 0;
			if (IParamValueQueue* q = data.outputParameterChanges->addParameterData (kLinkId, idx)) { q->addPoint (0, link ? 1 : 0, idx); shownLink = link; }
		}
		if (data.numSamples <= 0 || data.numInputs < 1 || data.numOutputs < 1) return kResultOk;
		AudioBusBuffers &ib = data.inputs[0], &ob = data.outputs[0];
		const int ci = ib.numChannels, co = ob.numChannels, n = data.numSamples;
		float **in = ib.channelBuffers32, **out = ob.channelBuffers32;
		if (!in || !out || ci < 1 || co < 1) return kResultOk;
		const DWORD wait = data.processMode == kOffline ? 5000 : (DWORD)std::max (5.0, 3000.0 * n / std::max (8000.0, processSetup.sampleRate));
		for (int at = 0; at < n; at += kMaxN) {
			const int m = std::min (kMaxN, n - at);
			for (int i = 0; i < m; i++) { // interleave (a mono track feeds both sides, as a guitar on one input)
				const float l = in[0][at + i], r = ci > 1 ? in[1][at + i] : l;
				xi[2 * i] = l; xi[2 * i + 1] = r;
			}
			const bool wet = !bypass && link && bridge.run (xi, yo, m, wait);
			if (!wet) memcpy (yo, xi, sizeof (float) * 2 * m);  // dry: Vitrium is not running (or bypassed)
			for (int i = 0; i < m; i++) {
				if (co > 1) { out[0][at + i] = yo[2 * i]; out[1][at + i] = yo[2 * i + 1]; }
				else out[0][at + i] = 0.5f * (yo[2 * i] + yo[2 * i + 1]);
			}
		}
		ob.silenceFlags = 0;
		return kResultOk;
	}

	tresult PLUGIN_API setState (IBStream* s) SMTG_OVERRIDE
	{
		int32 b = 0;
		if (s && s->read (&b, sizeof (b)) == kResultOk) { bypass = b != 0; setParamNormalized (kBypassId, bypass ? 1 : 0); }
		return kResultOk;
	}
	tresult PLUGIN_API getState (IBStream* s) SMTG_OVERRIDE
	{
		int32 b = bypass ? 1 : 0;
		return s ? s->write (&b, sizeof (b)) : kResultFalse;
	}

private:
	Bridge bridge;
	bool bypass = false, shownLink = false;
	float xi[2 * kMaxN], yo[2 * kMaxN];
};
}  // namespace vitrium

BEGIN_FACTORY_DEF ("Vitrium", "https://github.com/", "")
	DEF_CLASS2 (INLINE_UID (0x30454FF6, 0x6C3F4E37, 0xA2886908, 0xB2133E56), PClassInfo::kManyInstances, kVstAudioEffectClass,
	            "Vitrium", 0, "Fx|Distortion", "1.1.0", kVstVersionString, vitrium::Plugin::createInstance)
END_FACTORY
