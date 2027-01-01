// SPDX-License-Identifier: GPL-3.0-only
// Local ZIP entry point for OrBeats v0.24.0, 2026-12-30. No network operations.
#include "library.h"
#include "map_mods.h"
#include "model.h"
#include <fstream>
#include <iostream>
using namespace orb;

static void saveModelFile(const char* path, const Bytes& data) {
    std::ofstream out(path, std::ios::binary);
    out.exceptions(std::ios::badbit | std::ios::failbit);
    out.write(data.data(), data.size());
    out.close();
}

static void importModel() {
    std::ifstream title("name.txt", std::ios::binary);
    std::string name;
    if (!std::getline(title, name) || !isModel(name)) throw Refuse("invalid model name");
    std::ifstream stream("input.bin", std::ios::binary | std::ios::ate);
    auto len = stream.tellg();
    if (!stream || len <= 0 || len > 400000000) throw Refuse("missing, empty or oversized model");
    Bytes input(size_t(len), 0);
    stream.seekg(0);
    if (!stream.read(input.data(), len)) throw Refuse("model read failed");
    auto model = convertModel(name, input);
    auto facts = Object{{"id", ""}, {"name", model.name.empty() ? name.substr(0, name.rfind('.')) : model.name},
                        {"author", model.author}, {"missing", Array(model.missing.begin(), model.missing.end())}};
    saveModelFile("model.info", writeJson(facts));
    saveModelFile("model.bsm", model.data);
    const char* categories[] = {"sabers", "stages", "characters", "notes"};
    std::cout << categories[model.kind] << "\n";
}

int main(int argc,char**argv) {
 try {
    if (argc == 2 && std::string(argv[1]) == "--model") {
        importModel();
        return 0;
    }
    auto prior=loadLibrary();
    if (argc==1) {
        for (const auto& e:prior) std::cout<<e.id<<"\n";
        return 0;
    }
    if(argc!=3) throw Refuse("expected ZIP and mod mask");
    std::ifstream stream(argv[1], std::ios::binary|std::ios::ate);
    auto len=stream.tellg();
    if(!stream || len<=0 || len>100000000)throw Refuse("missing, empty or oversized input");
    Bytes input(size_t(len),0);
    stream.seekg(0);
    if(!stream.read(input.data(),len))throw Refuse("read failed");
    auto all=unzip(input);
    std::string folder;
    int found=0;
    for(const auto& item:all) {
        auto path=lower(item.first);
        if(path=="info.dat" || endsWith(path,"/info.dat")){
            folder=item.first.substr(0,item.first.size()-8);
            ++found;
        }
    }
    if(found!=1)throw Refuse("the zip must contain exactly one Info.dat");
    Files files;
    for(auto& item:all)if(startsWith(item.first,folder)) files.emplace(item.first.substr(folder.size()),std::move(item.second));
    const auto hash=mapHash(files);
    unsigned mask=std::stoul(argv[2]);
    auto result=convertMap(files,mask);
    MapSource src(files);
    auto mapper=src.info.textOr("_levelAuthorName","");
    auto details=writeJson(Object{{"metadata",Object{{"levelAuthorName",mapper}}},{"versions",Array{Object{{"hash",hash}}}}});
    auto song=prepareSong(files,result,details,hash);
    for(const auto& e:prior)if(e.id==song.entry.id) {std::cout<<"DUP\n";return 0;}
    if(song.entry.mods & ~mask)throw Refuse("required extension missing");
    installSong(song,"");
    auto after=loadLibrary();
    if(after.size()!=prior.size()+1 || after.back().id!=song.entry.id)throw Refuse("index verification failed");
    for(size_t i=0;i<prior.size();++i)if(after[i].id!=prior[i].id)throw Refuse("index changed");
    std::cout<<song.entry.id<<" | "<<song.entry.title<<" | "<<song.entry.author<<"\n";
    for(auto& s:result.changes) std::cout<<"  * "<<s<<"\n";
    return 0;
 }catch(const std::exception& e){std::cerr<<e.what()<<"\n";return 1;}
}
