// Vitrium VST3 bridge: the shared memory layout. Must match BRIDGE in live/plugin_bridge.mjs.
//   directory  Local\VitriumBridge1             header + MAX_SLOTS slots; an instance claims a free slot
//   per slot   Local\VitriumBridge1.<i>          one block: header + stereo input + stereo output (interleaved)
//   events     Local\VitriumBridge1.<i>.go / .done (auto-reset)
// The environment variable VITRIUM_BRIDGE overrides the name (tests).
#pragma once
#include <cstdint>

namespace vitrium {
constexpr uint32_t kMagic = 0x52425456;  // 'VTBR'
constexpr int kMaxSlots = 32;
constexpr int kMaxN = 8192;              // frames per exchange; bigger host blocks go in pieces
constexpr int kDirBytes = 64 + 32 * kMaxSlots;
constexpr int kSlotHdr = 64;
constexpr int kSlotBytes = kSlotHdr + 16 * kMaxN;

struct DirHeader { volatile long magic, version, heartbeat, enginePid; long pad[12]; };
// state: 0 free, 2 being claimed (by us), 1 claimed and filled in; served = gen once the engine's worker runs
struct Slot { volatile long state, pid, rate, maxBlock, served, gen, pad[2]; };
struct SlotHeader { volatile long frames, seq, done, bypass; long pad[12]; };
static_assert(sizeof(DirHeader) == 64 && sizeof(Slot) == 32 && sizeof(SlotHeader) == kSlotHdr, "layout");
}  // namespace vitrium
