// GPL-2.0-or-later, matching libresidfp. Native wrapper for standalone WASM.
#include "SID.h"
#include <cstdint>
#include <memory>
#include <array>
#include <algorithm>
#include <exception>
#include <cstring>
#include <cmath>
namespace {
constexpr int kChipCount = 6;
constexpr double kPalClock = 985248.0;
constexpr int kLabMaxCycles = 4096;
std::unique_ptr<reSIDfp::SID> lab_chip;
int16_t lab_pcm[kLabMaxCycles];
std::array<std::unique_ptr<reSIDfp::SID>, kChipCount> chips;
int16_t scratch[4096];
int16_t buffer[8192];
int32_t keys_acc_l[4096];
int32_t keys_acc_r[4096];
int32_t drums_acc_l[4096];
int32_t drums_acc_r[4096];
float stem_keys[8192];
float stem_drums[8192];
std::array<float, kChipCount> chip_pan{};
std::array<float, kChipCount> chip_gain{};
// Mute/solo for the synth SIDs (UI state, not saved in presets): 0 = muted, 1 = audible.
std::array<float, kChipCount> chip_mute_gain{};
std::array<float, kChipCount> chip_peak{};
// Hit level (drum pad velocity): a gain after the chip's output filter, so a change
// never steps the 6581's DC the way a $D418 volume change does. Glides ~1 ms per sample.
std::array<float, kChipCount> chip_level_target{};
std::array<float, kChipCount> chip_level_out{};
float chip_level_coef = 1.f;
int diagnostic_chip_count = kChipCount;
int init_stage = 0;
char init_error[256] = "";
constexpr double kPi = 3.14159265358979323846;
void record_error(const char* message) {
  std::strncpy(init_error, message, sizeof(init_error)-1);
  init_error[sizeof(init_error)-1] = '\0';
}
std::pair<float, float> pan_gains(float pan) {
  const float clamped = std::max(-1.f, std::min(1.f, pan));
  const float angle = static_cast<float>((clamped + 1.0) * 0.25 * kPi);
  return {std::cos(angle), std::sin(angle)};
}
float gain_from_db(int db) {
  if (db <= 0) return 1.f;
  return std::pow(10.f, static_cast<float>(db) / 20.f);
}
}
extern "C" {
int sid_init(int model, int sample_rate) {
  diagnostic_chip_count = kChipCount;
  init_stage = 1;
  init_error[0] = '\0';
  try {
    for (auto& chip : chips) {
      chip = std::make_unique<reSIDfp::SID>();
      init_stage = 2;
      chip->setChipModel(model == 8580 ? reSIDfp::CSG8580 : reSIDfp::MOS6581);
      init_stage = 3;
      chip->setSamplingParameters(kPalClock, reSIDfp::DECIMATE, sample_rate);
      init_stage = 4;
      chip->reset();
      init_stage = 5;
      chip->write(0x18,0x0f);
    }
    chip_gain.fill(1.f);
    chip_mute_gain.fill(1.f);
    chip_level_target.fill(1.f);
    chip_level_out.fill(1.f);
    chip_level_coef = 1.f - std::exp(-1.f / (0.001f * static_cast<float>(sample_rate)));
    for (int drum = 3; drum < kChipCount; ++drum) chip_gain[drum] = gain_from_db(6);
    init_stage = 6;
    return 1;
  } catch (const std::exception& err) { record_error(err.what()); for(auto& chip : chips)chip.reset(); return 0; }
    catch (...) { record_error("Unknown native exception"); for(auto& chip : chips)chip.reset(); return 0; }
}
int sid_init_stage() { return init_stage; }
const char* sid_init_error() { return init_error; }
int sid_set_chip_model(int chip, int model) {
  if (chip < 0 || chip >= kChipCount || !chips[chip]) return 0;
  try {
    chips[chip]->setChipModel(model == 8580 ? reSIDfp::CSG8580 : reSIDfp::MOS6581);
    chips[chip]->reset();
    chips[chip]->write(0x18,0x0f);
    return 1;
  } catch (const std::exception& err) {
    record_error(err.what());
    return 0;
  } catch (...) {
    record_error("Unknown native exception");
    return 0;
  }
}
void sid_set_pan(int chip, int panPercent) {
  if (chip < 0 || chip >= kChipCount) return;
  const float pan = static_cast<float>(std::max(-100, std::min(100, panPercent))) / 100.f;
  chip_pan[chip] = pan;
}
void sid_set_chip_gain(int chip, int gainDb) {
  if (chip < 0 || chip >= kChipCount) return;
  chip_gain[chip] = gain_from_db(gainDb);
}
// Hit level in per mille (0..1000): 1000 = the chip's full output.
void sid_set_chip_level(int chip, int levelPermille) {
  if (chip < 0 || chip >= kChipCount) return;
  chip_level_target[chip] = static_cast<float>(std::max(0, std::min(1000, levelPermille))) / 1000.f;
}
void sid_set_chip_mute(int chip, int muted) {
  if (chip < 0 || chip >= kChipCount) return;
  chip_mute_gain[chip] = muted ? 0.f : 1.f;
}
void sid_write(int reg, int value) {
  if(reg<0)return;
  const int index=reg/0x20, local=reg%0x20;
  if(index<kChipCount && local<=0x18 && chips[index]) chips[index]->write(local,static_cast<uint8_t>(value));
}
// Diagnostic only: excluded chips retain register writes but their clocks are paused.
int sid_set_diagnostic_chip_count(int count) {
  if (count != 1 && count != 2 && count != 3 && count != kChipCount) return 0;
  diagnostic_chip_count = count;
  for (int i = count; i < kChipCount; ++i) chip_peak[i] = 0.f;
  return diagnostic_chip_count;
}
}
namespace {
void clear_accumulators(int frames) {
  std::fill(keys_acc_l,keys_acc_l+frames,0);
  std::fill(keys_acc_r,keys_acc_r+frames,0);
  std::fill(drums_acc_l,drums_acc_l+frames,0);
  std::fill(drums_acc_r,drums_acc_r+frames,0);
}
// Clocks chips [first, end) into the integer bus accumulators. Shared by the
// single-thread render and the opt-in threaded render so both mix identically.
void accumulate_chips(int first, int end, int frames) {
  for (int index = first; index < end; ++index) {
    auto& chip = chips[index];
    if (!chip) continue;
    chip->clock(scratch, frames);
    float blockPeak = 0.f;
    const auto [leftGain, rightGain] = pan_gains(chip_pan[index]);
    const float busGain = chip_gain[index] * chip_mute_gain[index];
    constexpr float kBusDivisor = static_cast<float>(kChipCount);
    int32_t* busL = index < 3 ? keys_acc_l : drums_acc_l;
    int32_t* busR = index < 3 ? keys_acc_r : drums_acc_r;
    const float levelTarget = chip_level_target[index];
    float level = chip_level_out[index];
    for (int i = 0; i < frames; ++i) {
      level += (levelTarget - level) * chip_level_coef;
      const int32_t sample = static_cast<int32_t>(static_cast<float>(scratch[i]) * busGain * level);
      const float normalized = static_cast<float>(std::abs(sample)) / 32768.f;
      const float leftBus = normalized * leftGain / kBusDivisor;
      const float rightBus = normalized * rightGain / kBusDivisor;
      const float busPeak = std::max(leftBus, rightBus);
      if (busPeak > blockPeak) blockPeak = busPeak;
      busL[i] += static_cast<int32_t>(sample * leftGain);
      busR[i] += static_cast<int32_t>(sample * rightGain);
    }
    chip_level_out[index] = std::abs(levelTarget - level) < 1e-4f ? levelTarget : level;
    // Per-chip meters track post-pan bus contribution (matches mixed PCM master meter).
    chip_peak[index] = std::max(chip_peak[index] * 0.85f, blockPeak);
  }
}
}
extern "C" {
int sid_render(int frames) {
  if (!chips[0] || frames < 1 || frames > 4096) return 0;
  std::fill(buffer,buffer+frames*2,0);
  clear_accumulators(frames);
  accumulate_chips(0, diagnostic_chip_count, frames);
  const float stemScale = 1.f / (static_cast<float>(kChipCount) * 32768.f);
  for (int i = 0; i < frames; ++i) {
    const int32_t left = keys_acc_l[i] + drums_acc_l[i];
    const int32_t right = keys_acc_r[i] + drums_acc_r[i];
    buffer[i * 2] = static_cast<int16_t>(std::clamp(left / kChipCount, -32768, 32767));
    buffer[i * 2 + 1] = static_cast<int16_t>(std::clamp(right / kChipCount, -32768, 32767));
    stem_keys[i * 2] = static_cast<float>(keys_acc_l[i]) * stemScale;
    stem_keys[i * 2 + 1] = static_cast<float>(keys_acc_r[i]) * stemScale;
    stem_drums[i * 2] = static_cast<float>(drums_acc_l[i]) * stemScale;
    stem_drums[i * 2 + 1] = static_cast<float>(drums_acc_r[i]) * stemScale;
  }
  return frames;
}
// Opt-in threaded render: clocks only chips [first, first+count) and leaves the
// int32 bus accumulators for the caller, who sums them across instances and
// applies the same divisor, clamp and stem scale as sid_render.
int sid_render_range(int first, int count, int frames) {
  if (!chips[0] || frames < 1 || frames > 4096) return 0;
  if (first < 0 || count < 1 || first + count > kChipCount) return 0;
  clear_accumulators(frames);
  accumulate_chips(first, first + count, frames);
  return frames;
}
// 0 = keys left, 1 = keys right, 2 = drums left, 3 = drums right.
uintptr_t sid_bus_acc_ptr(int bus) {
  switch (bus) {
    case 0: return reinterpret_cast<uintptr_t>(keys_acc_l);
    case 1: return reinterpret_cast<uintptr_t>(keys_acc_r);
    case 2: return reinterpret_cast<uintptr_t>(drums_acc_l);
    case 3: return reinterpret_cast<uintptr_t>(drums_acc_r);
    default: return 0;
  }
}
uintptr_t sid_pcm_ptr() { return reinterpret_cast<uintptr_t>(buffer); }
uintptr_t sid_keys_pcm_ptr() { return reinterpret_cast<uintptr_t>(stem_keys); }
uintptr_t sid_drums_pcm_ptr() { return reinterpret_cast<uintptr_t>(stem_drums); }
uintptr_t sid_chip_peaks_ptr() { return reinterpret_cast<uintptr_t>(chip_peak.data()); }
void sid_reset() { for(auto& chip : chips)if(chip)chip->reset(); }

int sid_lab_init(int model, int sample_rate) {
  if ((model != 6581 && model != 8580) || sample_rate < 8000 || sample_rate > 96000) return 0;
  try {
    auto chip = std::make_unique<reSIDfp::SID>();
    chip->setChipModel(model == 8580 ? reSIDfp::CSG8580 : reSIDfp::MOS6581);
    chip->setSamplingParameters(kPalClock, reSIDfp::RESAMPLE, sample_rate);
    chip->reset();
    lab_chip = std::move(chip);
    return 1;
  } catch (...) {
    return 0;
  }
}
void sid_lab_write(int reg, int value) {
  if (lab_chip && reg >= 0 && reg <= 0x18) lab_chip->write(reg, static_cast<uint8_t>(value));
}
int sid_lab_clock(int cycles) {
  if (!lab_chip || cycles < 1 || cycles > kLabMaxCycles) return -1;
  return lab_chip->clock(static_cast<unsigned int>(cycles), lab_pcm);
}
uintptr_t sid_lab_pcm_ptr() { return reinterpret_cast<uintptr_t>(lab_pcm); }
}
