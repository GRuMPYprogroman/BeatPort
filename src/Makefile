CXXFLAGS = -O2 -std=c++17 -ffp-contract=off -ffunction-sections -fdata-sections -include cstring -include cstdint -include limits -include algorithm -include cmath
CPPFLAGS = -DORBEATS_OFFLINE -Iapp/core -Iplugin -isystem app/third_party -DMINIZ_NO_STDIO -DMINIZ_NO_TIME -DMINIZ_NO_ZLIB_COMPATIBLE_NAMES -DAPP_VERSION='"0.24.0"'
CFLAGS = -O2 -ffunction-sections -fdata-sections
SRC = $(filter-out app/core/clock.cpp,$(wildcard app/core/*.cpp)) $(wildcard app/third_party/meshoptimizer/*.cpp) app/host/platform_host.cpp local.cpp
OBJ = $(SRC:.cpp=.o) app/third_party/build.o app/third_party/miniz.o
orzip: $(OBJ)
	$(CXX) -Wl,--gc-sections -static-libstdc++ -static-libgcc -s -o $@ $(OBJ) -lcrypto -pthread -lm
clean:
	rm -f $(OBJ) orzip
