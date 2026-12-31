#include "platform.h"

#include <filesystem>
#include <fstream>
#include <mutex>
#include <thread>

namespace orb::platform {
namespace fs = std::filesystem;

static fs::path at(const std::string& path) {
    if (path.compare(0, 6, "/data/") && path.compare(0, 6, "/user/")) throw Refuse("invalid path");
    const char* root = getenv("ORBEATS_ROOT");
    if (!root || !*root) throw Refuse("set ORBEATS_ROOT first");
    return fs::u8path(root) / fs::u8path(path.substr(1));
}

std::optional<Bytes> readFile(const std::string& path, size_t limit) {
    const auto file = at(path);
    if (!fs::exists(file)) return std::nullopt;
    auto size = fs::file_size(file);
    if (size > limit) throw Refuse("cannot read " + path);
    Bytes out(size, '\0');
    std::ifstream input(file, std::ios::binary);
    if (!input.read(out.data(), size)) throw Refuse("cannot read " + path);
    return out;
}

void writeFile(const std::string& path, const Bytes& data) {
    std::ofstream out(at(path), std::ios::binary);
    out.write(data.data(), data.size());
    out.close();
    if (!out) throw Refuse("cannot write " + path);
}
bool renameFile(const std::string& from, const std::string& to) {
    std::error_code ec;
    fs::rename(at(from), at(to), ec);
    return !ec;
}
bool removeFile(const std::string& path) {
    std::error_code ec;
    return fs::is_regular_file(at(path), ec) && fs::remove(at(path), ec);
}
bool removeFolder(const std::string& path) {
    std::error_code ec;
    return fs::is_directory(at(path), ec) && fs::remove(at(path), ec);
}
bool makeFolder(const std::string& path) {
    return fs::create_directory(at(path)) || fs::is_directory(at(path));
}
bool exists(const std::string& path) { return fs::exists(at(path)); }
std::vector<std::string> listFolder(const std::string& path) {
    std::vector<std::string> out;
    for (const auto& entry : fs::directory_iterator(at(path))) out.push_back(entry.path().filename().u8string());
    return out;
}

Mutex::Mutex() : handle(new std::mutex) {}
Mutex::~Mutex() { delete static_cast<std::mutex*>(handle); }
void Mutex::lock() { static_cast<std::mutex*>(handle)->lock(); }
void Mutex::unlock() { static_cast<std::mutex*>(handle)->unlock(); }
void* startThread(const char*, void* (*run)(void*), void* argument) {
    return new std::thread(run, argument);
}
void waitForThread(void* handle) {
    auto thread = static_cast<std::thread*>(handle);
    thread->join();
    delete thread;
}
void sleepMs(int ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }
int64_t unixTime() { return std::time(nullptr); }
int64_t milliseconds() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now().time_since_epoch()).count();
}
void log(const std::string& line) { fprintf(stderr, "[app] %s\n", line.c_str()); }
}
