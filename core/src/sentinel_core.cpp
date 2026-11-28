#include "sentinel_core.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <fstream>
#include <iomanip>
#include <queue>
#include <regex>
#include <sstream>
#include <stdexcept>

namespace sentinel {

namespace {

constexpr std::array<uint32_t, 64> K256 = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u
};

inline uint32_t rotr(uint32_t x, uint32_t n) {
    return (x >> n) | (x << (32 - n));
}

class Sha256State {
public:
    Sha256State() {
        h_ = {0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
              0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u};
    }

    void update(const uint8_t* data, size_t len) {
        for (size_t i = 0; i < len; ++i) {
            buffer_[buf_len_++] = data[i];
            total_bits_ += 8;
            if (buf_len_ == 64) {
                compress(buffer_.data());
                buf_len_ = 0;
            }
        }
    }

    std::string digest_hex() {
        uint64_t final_bits = total_bits_;
        buffer_[buf_len_++] = 0x80;
        if (buf_len_ > 56) {
            while (buf_len_ < 64) buffer_[buf_len_++] = 0x00;
            compress(buffer_.data());
            buf_len_ = 0;
        }
        while (buf_len_ < 56) buffer_[buf_len_++] = 0x00;
        for (int i = 7; i >= 0; --i) {
            buffer_[buf_len_++] = static_cast<uint8_t>((final_bits >> (i * 8)) & 0xff);
        }
        compress(buffer_.data());

        std::ostringstream oss;
        oss << std::hex << std::setfill('0');
        for (uint32_t val : h_) {
            oss << std::setw(8) << val;
        }
        return oss.str();
    }

private:
    void compress(const uint8_t* block) {
        std::array<uint32_t, 64> w{};
        for (int i = 0; i < 16; ++i) {
            w[i] = (static_cast<uint32_t>(block[i * 4]) << 24) |
                   (static_cast<uint32_t>(block[i * 4 + 1]) << 16) |
                   (static_cast<uint32_t>(block[i * 4 + 2]) << 8) |
                   static_cast<uint32_t>(block[i * 4 + 3]);
        }
        for (int i = 16; i < 64; ++i) {
            uint32_t s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >> 3);
            uint32_t s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16] + s0 + w[i - 7] + s1;
        }

        uint32_t a = h_[0], b = h_[1], c = h_[2], d = h_[3];
        uint32_t e = h_[4], f = h_[5], g = h_[6], h = h_[7];

        for (int i = 0; i < 64; ++i) {
            uint32_t S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            uint32_t ch = (e & f) ^ ((~e) & g);
            uint32_t temp1 = h + S1 + ch + K256[i] + w[i];
            uint32_t S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
            uint32_t temp2 = S0 + maj;

            h = g;
            g = f;
            f = e;
            e = d + temp1;
            d = c;
            c = b;
            b = a;
            a = temp1 + temp2;
        }

        h_[0] += a; h_[1] += b; h_[2] += c; h_[3] += d;
        h_[4] += e; h_[5] += f; h_[6] += g; h_[7] += h;
    }

    std::array<uint32_t, 8> h_{};
    std::array<uint8_t, 64> buffer_{};
    size_t buf_len_ = 0;
    uint64_t total_bits_ = 0;
};

}  // namespace

void SentinelGraph::add_node(const std::string& node_id) {
    if (node_id.empty()) return;
    if (node_index_.find(node_id) == node_index_.end()) {
        node_index_[node_id] = nodes_.size();
        nodes_.push_back(node_id);
    }
}

void SentinelGraph::add_edge(const std::string& source, const std::string& target,
                             const std::string& relation_type, double weight) {
    add_node(source);
    add_node(target);
    if (source == target) return;
    edges_.push_back(GraphEdge{source, target, relation_type, weight > 0 ? weight : 1.0});
}

std::vector<std::string> SentinelGraph::shortest_path(const std::string& start,
                                                      const std::string& end) const {
    auto it_s = node_index_.find(start);
    auto it_e = node_index_.find(end);
    if (it_s == node_index_.end() || it_e == node_index_.end()) {
        return {};
    }
    size_t s = it_s->second;
    size_t t = it_e->second;
    if (s == t) return {start};

    size_t n = nodes_.size();
    std::vector<std::vector<size_t>> adj(n);
    for (const auto& edge : edges_) {
        size_t u = node_index_.at(edge.source);
        size_t v = node_index_.at(edge.target);
        adj[u].push_back(v);
        adj[v].push_back(u);
    }

    std::vector<int> parent(n, -1);
    std::vector<bool> visited(n, false);
    std::queue<size_t> q;
    visited[s] = true;
    q.push(s);

    bool found = false;
    while (!q.empty()) {
        size_t cur = q.front();
        q.pop();
        if (cur == t) {
            found = true;
            break;
        }
        for (size_t nxt : adj[cur]) {
            if (!visited[nxt]) {
                visited[nxt] = true;
                parent[nxt] = static_cast<int>(cur);
                q.push(nxt);
            }
        }
    }

    if (!found) return {};

    std::vector<std::string> path;
    for (int cur = static_cast<int>(t); cur != -1; cur = parent[cur]) {
        path.push_back(nodes_[cur]);
    }
    std::reverse(path.begin(), path.end());
    return path;
}

GraphAnalysisResult SentinelGraph::analyze(const std::string& path_start,
                                           const std::string& path_end) const {
    GraphAnalysisResult res;
    size_t n = nodes_.size();
    res.node_count = static_cast<int>(n);
    res.edge_count = static_cast<int>(edges_.size());

    if (n == 0) return res;

    std::vector<std::vector<size_t>> adj(n);
    std::vector<double> weighted_deg(n, 0.0);
    for (const auto& edge : edges_) {
        size_t u = node_index_.at(edge.source);
        size_t v = node_index_.at(edge.target);
        adj[u].push_back(v);
        adj[v].push_back(u);
        weighted_deg[u] += edge.weight;
        weighted_deg[v] += edge.weight;
    }

    // Connected components via BFS
    std::vector<int> comp(n, -1);
    int comp_count = 0;
    for (size_t i = 0; i < n; ++i) {
        if (comp[i] == -1) {
            std::queue<size_t> q;
            q.push(i);
            comp[i] = comp_count;
            while (!q.empty()) {
                size_t cur = q.front();
                q.pop();
                for (size_t nxt : adj[cur]) {
                    if (comp[nxt] == -1) {
                        comp[nxt] = comp_count;
                        q.push(nxt);
                    }
                }
            }
            comp_count++;
        }
    }
    res.connected_components = comp_count;

    if (n > 1) {
        double max_edges = static_cast<double>(n) * static_cast<double>(n - 1) / 2.0;
        res.density = std::min(1.0, static_cast<double>(edges_.size()) / max_edges);
    }

    for (size_t i = 0; i < n; ++i) {
        int deg = static_cast<int>(adj[i].size());
        double norm = n > 1 ? static_cast<double>(deg) / static_cast<double>(n - 1) : 0.0;
        res.centralities.push_back(NodeCentrality{
            nodes_[i], deg, norm, weighted_deg[i], comp[i]
        });
    }

    std::sort(res.centralities.begin(), res.centralities.end(),
              [](const NodeCentrality& a, const NodeCentrality& b) {
                  if (a.degree != b.degree) return a.degree > b.degree;
                  return a.weighted_score > b.weighted_score;
              });

    // Tarjan bridge finding on simple graph
    std::vector<int> tin(n, -1), low(n, -1);
    int timer = 0;
    auto dfs = [&](auto& self, size_t u, int p) -> void {
        tin[u] = low[u] = timer++;
        for (size_t v : adj[u]) {
            if (static_cast<int>(v) == p) continue;
            if (tin[v] != -1) {
                low[u] = std::min(low[u], tin[v]);
            } else {
                self(self, v, static_cast<int>(u));
                low[u] = std::min(low[u], low[v]);
                if (low[v] > tin[u]) {
                    res.bridges.emplace_back(nodes_[u], nodes_[v]);
                }
            }
        }
    };
    for (size_t i = 0; i < n; ++i) {
        if (tin[i] == -1) dfs(dfs, i, -1);
    }

    if (!path_start.empty() && !path_end.empty()) {
        res.shortest_path = shortest_path(path_start, path_end);
        res.path_found = !res.shortest_path.empty();
    }

    return res;
}

std::string sha256_bytes(const uint8_t* data, size_t length) {
    Sha256State st;
    if (length > 0 && data != nullptr) {
        st.update(data, length);
    }
    return st.digest_hex();
}

std::string sha256_string(const std::string& input) {
    return sha256_bytes(reinterpret_cast<const uint8_t*>(input.data()), input.size());
}

std::string sha256_file(const std::string& filepath) {
    std::ifstream file(filepath, std::ios::binary);
    if (!file.is_open()) {
        throw std::runtime_error("Unable to open file for SHA-256 verification: " + filepath);
    }
    Sha256State st;
    std::array<char, 8192> buf{};
    while (file.read(buf.data(), static_cast<std::streamsize>(buf.size())) || file.gcount() > 0) {
        st.update(reinterpret_cast<const uint8_t*>(buf.data()),
                  static_cast<size_t>(file.gcount()));
        if (file.eof()) break;
    }
    return st.digest_hex();
}

bool verify_file_integrity(const std::string& filepath, const std::string& expected_sha256) {
    std::string actual = sha256_file(filepath);
    std::string normalized;
    normalized.reserve(expected_sha256.size());
    for (char ch : expected_sha256) {
        if (!std::isspace(static_cast<unsigned char>(ch))) {
            normalized.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(ch))));
        }
    }
    if (actual.size() != normalized.size()) return false;
    uint8_t diff = 0;
    for (size_t i = 0; i < actual.size(); ++i) {
        diff |= static_cast<uint8_t>(actual[i] ^ normalized[i]);
    }
    return diff == 0;
}

RecordValidationResult validate_case_record(const std::string& case_ref,
                                            const std::string& title,
                                            const std::string& priority,
                                            const std::string& status) {
    RecordValidationResult result;
    std::string trimmed_ref = case_ref;
    std::transform(trimmed_ref.begin(), trimmed_ref.end(), trimmed_ref.begin(),
                   [](unsigned char c) { return static_cast<char>(std::toupper(c)); });
    result.normalized_ref = trimmed_ref;

    static const std::regex ref_pattern("^[A-Z0-9]{2,8}-[0-9]{4}-[0-9]{2,6}$");
    if (!std::regex_match(trimmed_ref, ref_pattern)) {
        result.errors.push_back("Case reference must match format PREFIX-YYYY-NNN (e.g. NX-2026-001).");
    }
    if (title.size() < 3 || title.size() > 180) {
        result.errors.push_back("Case title must be between 3 and 180 characters.");
    }
    if (priority != "Low" && priority != "Medium" && priority != "High" && priority != "Critical") {
        result.errors.push_back("Invalid priority level.");
    }
    if (status != "Open" && status != "Active" && status != "Under Review" && status != "Closed") {
        result.errors.push_back("Invalid case status.");
    }

    result.valid = result.errors.empty();
    return result;
}

RecordValidationResult validate_coordinates(double latitude, double longitude) {
    RecordValidationResult result;
    if (!std::isfinite(latitude) || latitude < -90.0 || latitude > 90.0) {
        result.errors.push_back("Latitude must be within [-90, 90].");
    }
    if (!std::isfinite(longitude) || longitude < -180.0 || longitude > 180.0) {
        result.errors.push_back("Longitude must be within [-180, 180].");
    }
    result.valid = result.errors.empty();
    return result;
}

TimelineAnalysisResult analyze_timeline(const std::vector<int64_t>& epoch_seconds,
                                        int64_t burst_threshold_sec) {
    TimelineAnalysisResult res;
    if (epoch_seconds.empty()) return res;

    std::vector<int64_t> sorted = epoch_seconds;
    std::sort(sorted.begin(), sorted.end());

    res.event_count = static_cast<int>(sorted.size());
    res.min_epoch_sec = sorted.front();
    res.max_epoch_sec = sorted.back();
    res.total_span_sec = res.max_epoch_sec - res.min_epoch_sec;

    if (sorted.size() == 1) {
        res.burst_clusters = 1;
        return res;
    }

    double sum_gaps = 0.0;
    int clusters = 1;
    for (size_t i = 1; i < sorted.size(); ++i) {
        int64_t gap = sorted[i] - sorted[i - 1];
        sum_gaps += static_cast<double>(gap);
        if (gap > res.max_gap_sec) {
            res.max_gap_sec = gap;
        }
        if (gap > burst_threshold_sec) {
            clusters++;
        }
    }
    res.mean_interval_sec = sum_gaps / static_cast<double>(sorted.size() - 1);
    res.burst_clusters = clusters;
    return res;
}

}  // namespace sentinel
