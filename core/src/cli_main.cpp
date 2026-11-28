#include "sentinel_core.hpp"

#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

std::string json_escape(const std::string& s) {
    std::ostringstream oss;
    for (char c : s) {
        switch (c) {
            case '"': oss << "\\\""; break;
            case '\\': oss << "\\\\"; break;
            case '\n': oss << "\\n"; break;
            case '\r': oss << "\\r"; break;
            case '\t': oss << "\\t"; break;
            default: oss << c; break;
        }
    }
    return oss.str();
}

}  // namespace

int main(int argc, char* argv[]) {
    if (argc < 2) {
        std::cerr << "{\"error\":\"Missing command\"}\n";
        return 1;
    }

    std::string cmd = argv[1];

    try {
        if (cmd == "health") {
            std::cout << "{\"engine\":\"SENTINEL CORE\",\"std\":\"C++20\",\"status\":\"Nominal\"}\n";
            return 0;
        }

        if (cmd == "sha256-file") {
            if (argc < 3) {
                std::cerr << "{\"error\":\"Missing filepath\"}\n";
                return 1;
            }
            std::string hash = sentinel::sha256_file(argv[2]);
            std::cout << "{\"sha256\":\"" << hash << "\"}\n";
            return 0;
        }

        if (cmd == "verify-file") {
            if (argc < 4) {
                std::cerr << "{\"error\":\"Usage: verify-file <path> <expected_sha256>\"}\n";
                return 1;
            }
            std::string actual = sentinel::sha256_file(argv[2]);
            bool match = sentinel::verify_file_integrity(argv[2], argv[3]);
            std::cout << "{\"verified\":" << (match ? "true" : "false")
                      << ",\"actual_sha256\":\"" << actual << "\"}\n";
            return 0;
        }

        if (cmd == "graph") {
            // Reads line-delimited protocol from stdin:
            // PATH <start> <end>
            // NODE <id>
            // EDGE <source> <target> <weight> <relation>
            sentinel::SentinelGraph graph;
            std::string path_start, path_end;
            std::string line;
            while (std::getline(std::cin, line)) {
                if (line.empty()) continue;
                std::istringstream iss(line);
                std::string tag;
                iss >> tag;
                if (tag == "PATH") {
                    iss >> path_start >> path_end;
                } else if (tag == "NODE") {
                    std::string id;
                    iss >> id;
                    graph.add_node(id);
                } else if (tag == "EDGE") {
                    std::string src, dst, rel;
                    double w = 1.0;
                    iss >> src >> dst >> w >> rel;
                    graph.add_edge(src, dst, rel.empty() ? "linked" : rel, w);
                }
            }
            auto res = graph.analyze(path_start, path_end);
            std::cout << "{";
            std::cout << "\"engine\":\"SENTINEL CORE C++20\",";
            std::cout << "\"node_count\":" << res.node_count << ",";
            std::cout << "\"edge_count\":" << res.edge_count << ",";
            std::cout << "\"connected_components\":" << res.connected_components << ",";
            std::cout << "\"density\":" << res.density << ",";
            std::cout << "\"path_found\":" << (res.path_found ? "true" : "false") << ",";

            std::cout << "\"shortest_path\":[";
            for (size_t i = 0; i < res.shortest_path.size(); ++i) {
                if (i > 0) std::cout << ",";
                std::cout << "\"" << json_escape(res.shortest_path[i]) << "\"";
            }
            std::cout << "],";

            std::cout << "\"bridges\":[";
            for (size_t i = 0; i < res.bridges.size(); ++i) {
                if (i > 0) std::cout << ",";
                std::cout << "[\"" << json_escape(res.bridges[i].first) << "\",\""
                          << json_escape(res.bridges[i].second) << "\"]";
            }
            std::cout << "],";

            std::cout << "\"centralities\":[";
            for (size_t i = 0; i < res.centralities.size(); ++i) {
                const auto& c = res.centralities[i];
                if (i > 0) std::cout << ",";
                std::cout << "{\"node_id\":\"" << json_escape(c.node_id)
                          << "\",\"degree\":" << c.degree
                          << ",\"normalized_degree\":" << c.normalized_degree
                          << ",\"weighted_score\":" << c.weighted_score
                          << ",\"component_id\":" << c.component_id << "}";
            }
            std::cout << "]}\n";
            return 0;
        }

        if (cmd == "timeline") {
            std::vector<int64_t> epochs;
            int64_t val = 0;
            while (std::cin >> val) {
                epochs.push_back(val);
            }
            auto res = sentinel::analyze_timeline(epochs);
            std::cout << "{"
                      << "\"engine\":\"SENTINEL CORE C++20\","
                      << "\"event_count\":" << res.event_count << ","
                      << "\"total_span_sec\":" << res.total_span_sec << ","
                      << "\"mean_interval_sec\":" << res.mean_interval_sec << ","
                      << "\"max_gap_sec\":" << res.max_gap_sec << ","
                      << "\"burst_clusters\":" << res.burst_clusters
                      << "}\n";
            return 0;
        }

        std::cerr << "{\"error\":\"Unknown command\"}\n";
        return 1;
    } catch (const std::exception& ex) {
        std::cerr << "{\"error\":\"" << json_escape(ex.what()) << "\"}\n";
        return 1;
    }
}
