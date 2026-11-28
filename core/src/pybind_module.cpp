#include <pybind11/pybind11.h>
#include <pybind11/stl.h>
#include "sentinel_core.hpp"

namespace py = pybind11;

PYBIND11_MODULE(sentinel_core_py, m) {
    m.doc() = "SENTINEL CORE C++20 analytical engine bindings for NEXUS SENTINEL";

    py::class_<sentinel::NodeCentrality>(m, "NodeCentrality")
        .def_readonly("node_id", &sentinel::NodeCentrality::node_id)
        .def_readonly("degree", &sentinel::NodeCentrality::degree)
        .def_readonly("normalized_degree", &sentinel::NodeCentrality::normalized_degree)
        .def_readonly("weighted_score", &sentinel::NodeCentrality::weighted_score)
        .def_readonly("component_id", &sentinel::NodeCentrality::component_id);

    py::class_<sentinel::GraphAnalysisResult>(m, "GraphAnalysisResult")
        .def_readonly("node_count", &sentinel::GraphAnalysisResult::node_count)
        .def_readonly("edge_count", &sentinel::GraphAnalysisResult::edge_count)
        .def_readonly("connected_components", &sentinel::GraphAnalysisResult::connected_components)
        .def_readonly("density", &sentinel::GraphAnalysisResult::density)
        .def_readonly("centralities", &sentinel::GraphAnalysisResult::centralities)
        .def_readonly("bridges", &sentinel::GraphAnalysisResult::bridges)
        .def_readonly("shortest_path", &sentinel::GraphAnalysisResult::shortest_path)
        .def_readonly("path_found", &sentinel::GraphAnalysisResult::path_found);

    py::class_<sentinel::RecordValidationResult>(m, "RecordValidationResult")
        .def_readonly("valid", &sentinel::RecordValidationResult::valid)
        .def_readonly("errors", &sentinel::RecordValidationResult::errors)
        .def_readonly("normalized_ref", &sentinel::RecordValidationResult::normalized_ref);

    py::class_<sentinel::TimelineAnalysisResult>(m, "TimelineAnalysisResult")
        .def_readonly("event_count", &sentinel::TimelineAnalysisResult::event_count)
        .def_readonly("min_epoch_sec", &sentinel::TimelineAnalysisResult::min_epoch_sec)
        .def_readonly("max_epoch_sec", &sentinel::TimelineAnalysisResult::max_epoch_sec)
        .def_readonly("total_span_sec", &sentinel::TimelineAnalysisResult::total_span_sec)
        .def_readonly("mean_interval_sec", &sentinel::TimelineAnalysisResult::mean_interval_sec)
        .def_readonly("max_gap_sec", &sentinel::TimelineAnalysisResult::max_gap_sec)
        .def_readonly("burst_clusters", &sentinel::TimelineAnalysisResult::burst_clusters);

    py::class_<sentinel::SentinelGraph>(m, "SentinelGraph")
        .def(py::init<>())
        .def("add_node", &sentinel::SentinelGraph::add_node)
        .def("add_edge", &sentinel::SentinelGraph::add_edge,
             py::arg("source"), py::arg("target"),
             py::arg("relation_type") = "linked", py::arg("weight") = 1.0)
        .def("shortest_path", &sentinel::SentinelGraph::shortest_path)
        .def("analyze", &sentinel::SentinelGraph::analyze,
             py::arg("path_start") = "", py::arg("path_end") = "");

    m.def("sha256_string", &sentinel::sha256_string, "Compute SHA-256 hex digest of a string");
    m.def("sha256_file", &sentinel::sha256_file, "Compute SHA-256 hex digest of a file");
    m.def("verify_file_integrity", &sentinel::verify_file_integrity,
          "Verify a file's SHA-256 digest in constant time");
    m.def("validate_case_record", &sentinel::validate_case_record,
          "Validate structured case record fields");
    m.def("validate_coordinates", &sentinel::validate_coordinates,
          "Validate WGS84 latitude and longitude bounds");
    m.def("analyze_timeline", &sentinel::analyze_timeline,
          py::arg("epoch_seconds"), py::arg("burst_threshold_sec") = 3600,
          "Compute temporal spacing and burst clusters");
}
