#include "sentinel_core.hpp"

#include <cassert>
#include <cstdio>
#include <fstream>
#include <iostream>

int main() {
    // 1. Test FIPS 180-4 SHA-256 known vectors
    assert(sentinel::sha256_string("") ==
           "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    assert(sentinel::sha256_string("abc") ==
           "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

    // 2. Test file SHA-256 & integrity verification
    const std::string tmp_path = "/tmp/sentinel_core_test_artifact.txt";
    {
        std::ofstream out(tmp_path, std::ios::binary);
        out << "NEXUS-SENTINEL-TEST-PAYLOAD";
    }
    std::string file_hash = sentinel::sha256_file(tmp_path);
    assert(sentinel::verify_file_integrity(tmp_path, file_hash) == true);
    assert(sentinel::verify_file_integrity(tmp_path, "0000000000000000") == false);
    std::remove(tmp_path.c_str());

    // 3. Test graph shortest path, components, and bridges
    sentinel::SentinelGraph graph;
    graph.add_edge("A", "B", "financial", 1.5);
    graph.add_edge("B", "C", "corporate", 2.0);
    graph.add_edge("C", "D", "location", 1.0);
    graph.add_edge("X", "Y", "associate", 1.0);

    auto result = graph.analyze("A", "D");
    assert(result.node_count == 6);
    assert(result.edge_count == 4);
    assert(result.connected_components == 2);
    assert(result.path_found == true);
    assert(result.shortest_path.size() == 4);
    assert(result.shortest_path[0] == "A" && result.shortest_path[3] == "D");
    assert(result.bridges.size() == 4);

    // 4. Test case & coordinate validation
    auto valid_case = sentinel::validate_case_record("nx-2026-001", "Harbor Logistics Review", "High", "Active");
    assert(valid_case.valid == true);
    assert(valid_case.normalized_ref == "NX-2026-001");

    auto invalid_case = sentinel::validate_case_record("bad", "x", "Invalid", "BadStatus");
    assert(invalid_case.valid == false);
    assert(invalid_case.errors.size() == 4);

    assert(sentinel::validate_coordinates(38.8977, -77.0365).valid == true);
    assert(sentinel::validate_coordinates(95.0, 0.0).valid == false);

    // 5. Test timeline burst clustering
    auto tl = sentinel::analyze_timeline({1000, 1200, 1500, 10000, 10300}, 3600);
    assert(tl.event_count == 5);
    assert(tl.total_span_sec == 9300);
    assert(tl.max_gap_sec == 8500);
    assert(tl.burst_clusters == 2);

    std::cout << "SENTINEL CORE C++20 unit tests passed (5/5 suites).\n";
    return 0;
}
