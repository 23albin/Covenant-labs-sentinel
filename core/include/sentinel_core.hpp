#pragma once

#include <cstdint>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace sentinel {

struct GraphEdge {
    std::string source;
    std::string target;
    std::string relation_type;
    double weight = 1.0;
};

struct NodeCentrality {
    std::string node_id;
    int degree = 0;
    double normalized_degree = 0.0;
    double weighted_score = 0.0;
    int component_id = 0;
};

struct GraphAnalysisResult {
    int node_count = 0;
    int edge_count = 0;
    int connected_components = 0;
    double density = 0.0;
    std::vector<NodeCentrality> centralities;
    std::vector<std::pair<std::string, std::string>> bridges;
    std::vector<std::string> shortest_path;
    bool path_found = false;
};

struct RecordValidationResult {
    bool valid = false;
    std::vector<std::string> errors;
    std::string normalized_ref;
};

struct TimelineAnalysisResult {
    int event_count = 0;
    int64_t min_epoch_sec = 0;
    int64_t max_epoch_sec = 0;
    int64_t total_span_sec = 0;
    double mean_interval_sec = 0.0;
    int64_t max_gap_sec = 0;
    int burst_clusters = 0;
};

class SentinelGraph {
public:
    void add_node(const std::string& node_id);
    void add_edge(const std::string& source, const std::string& target,
                  const std::string& relation_type = "linked", double weight = 1.0);

    std::vector<std::string> shortest_path(const std::string& start, const std::string& end) const;
    GraphAnalysisResult analyze(const std::string& path_start = "", const std::string& path_end = "") const;

private:
    std::vector<std::string> nodes_;
    std::unordered_map<std::string, size_t> node_index_;
    std::vector<GraphEdge> edges_;
};

// Pure C++20 SHA-256 implementation (FIPS 180-4)
std::string sha256_bytes(const uint8_t* data, size_t length);
std::string sha256_string(const std::string& input);
std::string sha256_file(const std::string& filepath);
bool verify_file_integrity(const std::string& filepath, const std::string& expected_sha256);

// Structured record validation utilities
RecordValidationResult validate_case_record(const std::string& case_ref,
                                            const std::string& title,
                                            const std::string& priority,
                                            const std::string& status);
RecordValidationResult validate_coordinates(double latitude, double longitude);

// Timeline temporal clustering & gap analytics
TimelineAnalysisResult analyze_timeline(const std::vector<int64_t>& epoch_seconds,
                                        int64_t burst_threshold_sec = 3600);

}  // namespace sentinel
