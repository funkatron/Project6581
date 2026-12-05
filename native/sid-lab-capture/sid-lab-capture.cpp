/*
 * Project6581 SID Instrument Lab native register capture.
 * GPL-2.0-or-later — links against libsidplayfp.
 */
#include "config.h"
#include "sidplayfp/sidplayfp.h"
#include "sidplayfp/SidTune.h"
#include "sidplayfp/SidConfig.h"
#include "sidplayfp/SidTuneInfo.h"
#include "builders/residfp-builder/residfp.h"
#include "SidRegisterTrace.h"

#include <charconv>
#include <chrono>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <set>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

namespace
{
constexpr size_t maxSidBytes = 1024 * 1024;
constexpr size_t maxEncodedBytes = 4 * ((maxSidBytes + 2) / 3);
constexpr size_t maxRequestBytes = maxEncodedBytes + 4096;
using Clock = std::chrono::steady_clock;
using libsidplayfp::event_clock_t;

struct CaptureRequest
{
    unsigned subtune = 1;
    uint64_t maxCycles = 9'852'480;
    size_t maxEvents = 1'000'000;
    unsigned timeoutMs = 60'000;
    std::string_view sidBase64;
};

std::string readStdin()
{
    std::string data;
    char buffer[8192];
    while (std::cin.read(buffer, sizeof(buffer)) || std::cin.gcount() > 0)
    {
        data.append(buffer, static_cast<size_t>(std::cin.gcount()));
        if (data.size() > maxRequestBytes)
            throw std::runtime_error("Capture request too large");
    }
    return data;
}

// This protocol accepts a bounded flat JSON object with ASCII keys,
// decimal integers and a Base64 string. No escaped strings are needed.
class RequestParser
{
    std::string_view body;

    bool consume(char token)
    {
        const auto start = body.find_first_not_of(" \t\n\r");
        body.remove_prefix(start == body.npos ? body.size() : start);
        if (body.empty() || body.front() != token)
            return false;
        body.remove_prefix(1);
        return true;
    }

    void expect(char token)
    {
        if (!consume(token))
            throw std::runtime_error("Invalid capture request syntax");
    }

    std::string_view string()
    {
        expect('"');
        const auto end = body.find('"');
        if (end == body.npos || body.substr(0, end).find('\\') != body.npos)
            throw std::runtime_error("Invalid capture request string");
        const auto value = body.substr(0, end);
        body.remove_prefix(end + 1);
        return value;
    }

    uint64_t integer(uint64_t max)
    {
        auto value = string_view_without_whitespace();
        uint64_t result = 0;
        const auto [end, error] = std::from_chars(value.data(), value.data() + value.size(), result);
        const auto digits = end - value.data();
        if (error != std::errc{} || result == 0 || result > max ||
            (digits > 1 && value.front() == '0'))
            throw std::runtime_error("Capture request integer out of range");
        body.remove_prefix(static_cast<size_t>(digits));
        return result;
    }

    std::string_view string_view_without_whitespace()
    {
        const auto start = body.find_first_not_of(" \t\n\r");
        if (start == body.npos)
            throw std::runtime_error("Missing capture request value");
        body.remove_prefix(start);
        return body;
    }

public:
    explicit RequestParser(std::string_view input) : body(input) {}

    CaptureRequest parse()
    {
        CaptureRequest result;
        std::set<std::string_view> keys;
        expect('{');
        do
        {
            const auto key = string();
            if (!keys.insert(key).second)
                throw std::runtime_error("Duplicate capture request key");
            expect(':');
            if (key == "schemaVersion")
                integer(1);
            else if (key == "subtune")
                result.subtune = static_cast<unsigned>(integer(256));
            else if (key == "maxCycles")
                result.maxCycles = integer(200'000'000);
            else if (key == "maxEvents")
                result.maxEvents = integer(1'000'000);
            else if (key == "timeoutMs")
                result.timeoutMs = static_cast<unsigned>(integer(120'000));
            else if (key == "sidBase64")
                result.sidBase64 = string();
            else
                throw std::runtime_error("Unknown capture request key");
        } while (consume(','));
        expect('}');
        if (body.find_first_not_of(" \t\n\r") != body.npos || result.sidBase64.empty())
            throw std::runtime_error("Invalid capture request");
        return result;
    }
};

std::vector<uint8_t> decodeBase64(std::string_view input)
{
    constexpr std::string_view alphabet =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    if (input.size() > maxEncodedBytes || input.size() % 4 != 0)
        throw std::runtime_error("Invalid sidBase64 length");
    std::vector<uint8_t> result;
    result.reserve(input.size() / 4 * 3);
    for (size_t i = 0; i < input.size(); i += 4)
    {
        uint32_t value = 0;
        unsigned padding = 0;
        for (size_t j = 0; j < 4; ++j)
        {
            const char symbol = input[i + j];
            value <<= 6;
            if (symbol == '=' && i + 4 == input.size() && j >= 2)
            {
                ++padding;
                continue;
            }
            const auto digit = alphabet.find(symbol);
            if (digit == alphabet.npos || padding != 0)
                throw std::runtime_error("Invalid sidBase64 character or padding");
            value |= static_cast<uint32_t>(digit);
        }
        if ((padding == 2 && (value & 0xffff) != 0) ||
            (padding == 1 && (value & 0xff) != 0))
            throw std::runtime_error("Noncanonical sidBase64 padding bits");
        result.push_back(static_cast<uint8_t>(value >> 16));
        if (padding < 2)
            result.push_back(static_cast<uint8_t>(value >> 8));
        if (padding < 1)
            result.push_back(static_cast<uint8_t>(value));
    }
    if (result.size() > maxSidBytes)
        throw std::runtime_error("SID file exceeds capture limit");
    return result;
}

enum class Stop { Running, CycleBudget, EventLimit, Timeout };

struct SidEvent
{
    uint64_t cycle;
    unsigned chip;
    unsigned registerIndex;
    unsigned value;
};

struct TraceCollector
{
    const CaptureRequest& request;
    Clock::time_point deadline;
    std::vector<SidEvent> events;
    Stop stop = Stop::Running;
    event_clock_t origin = -1;
    uint64_t elapsed = 0;
    double clockHz = 0;
    bool deadlineReached = false;
};

bool beforeClock(void *user, event_clock_t now, event_clock_t next, double clockHz)
{
    auto& trace = *static_cast<TraceCollector *>(user);
    if (trace.origin < 0)
    {
        trace.origin = now;
        trace.clockHz = clockHz;
    }
    if (trace.deadlineReached && trace.stop == Stop::Running)
        trace.stop = Stop::Timeout;
    if (trace.stop != Stop::Running)
        return false;
    const auto upcoming = static_cast<uint64_t>(next - trace.origin);
    if (upcoming > trace.request.maxCycles)
    {
        trace.elapsed = trace.request.maxCycles; // No scheduler event falls in the remaining idle cycles.
        trace.stop = Stop::CycleBudget;
        return false;
    }
    trace.elapsed = upcoming;
    return true;
}

void onWrite(void *user, event_clock_t cycle, unsigned chip, unsigned reg, uint8_t value)
{
    auto& trace = *static_cast<TraceCollector *>(user);
    if (trace.events.size() == trace.request.maxEvents)
    {
        trace.stop = Stop::EventLimit;
        return;
    }
    trace.events.push_back({static_cast<uint64_t>(cycle - trace.origin), chip, reg, value});
}

void emit(std::ostream& output, const TraceCollector& trace)
{
    const char *reason = trace.stop == Stop::CycleBudget ? "cycle-budget"
        : trace.stop == Stop::EventLimit ? "event-limit" : "timeout";
    output << "{\"completion\":{\"reason\":\"" << reason
              << "\",\"elapsedCycles\":" << trace.elapsed
              << ",\"clockHz\":" << std::setprecision(12) << trace.clockHz
              << ",\"clock\":\"" << (trace.clockHz < 1'000'000 ? "PAL" : "NTSC")
              << "\",\"truncated\":" << (trace.stop == Stop::CycleBudget ? "false" : "true")
              << "},\"events\":[";
    bool first = true;
    for (const SidEvent& event : trace.events)
    {
        if (!first)
            output << ',';
        first = false;
        output << "{\"cycle\":" << event.cycle
                  << ",\"chip\":" << event.chip
                  << ",\"register\":" << event.registerIndex
                  << ",\"value\":" << event.value << '}';
    }
    output << "]}\n";
}

void capture(std::string_view input, std::ostream& output)
{
    if (input.size() > maxRequestBytes)
        throw std::runtime_error("Capture request too large");
    const auto request = RequestParser(input).parse();
    const auto sid = decodeBase64(request.sidBase64);
    SidTune tune(sid.data(), static_cast<uint_least32_t>(sid.size()));
    if (!tune.getStatus())
        throw std::runtime_error(tune.statusString());
    if (request.subtune > tune.getInfo()->songs())
        throw std::runtime_error("Subtune out of range");
    tune.selectSong(request.subtune);

    ReSIDfpBuilder builder("Project6581 sid-lab-capture");
    builder.create(static_cast<unsigned>(tune.getInfo()->sidChips()));
    if (!builder.getStatus())
        throw std::runtime_error(builder.error());

    sidplayfp engine;
    SidConfig config;
    config.sidEmulation = &builder;
    config.defaultC64Model = SidConfig::PAL;
    config.frequency = 44100;
    config.samplingMethod = SidConfig::INTERPOLATE;
    config.playback = SidConfig::MONO;
    config.powerOnDelay = 0;
    if (!engine.config(config) || !engine.load(&tune))
        throw std::runtime_error(engine.error());

    TraceCollector trace{request, Clock::now() + std::chrono::milliseconds(request.timeoutMs), {}};
    libsidplayfp::SidRegisterTraceSink sink{onWrite, beforeClock, &trace};
    libsidplayfp::setSidRegisterTraceSink(&sink);
    while (trace.stop == Stop::Running)
    {
        trace.deadlineReached = Clock::now() >= trace.deadline;
        if (engine.play(4096) < 0)
        {
            libsidplayfp::setSidRegisterTraceSink(nullptr);
            throw std::runtime_error(engine.error());
        }
    }
    libsidplayfp::setSidRegisterTraceSink(nullptr);
    emit(output, trace);
}
} // namespace

#ifdef __EMSCRIPTEN__
namespace
{
std::string result;
std::string errorMessage;
}

extern "C" const char* sid_lab_capture(const char* input)
{
    try
    {
        std::ostringstream output;
        capture(input, output);
        result = output.str();
        return result.c_str();
    }
    catch (const std::exception& error)
    {
        errorMessage = error.what();
        return nullptr;
    }
}

extern "C" const char* sid_lab_capture_error()
{
    return errorMessage.c_str();
}
#else
int main()
{
    try
    {
        capture(readStdin(), std::cout);
        return std::cout ? 0 : 1;
    }
    catch (const std::exception& error)
    {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
#endif
