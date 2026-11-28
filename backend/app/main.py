import hashlib
import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    import sentinel_core_py
    HAS_CPP_PYBIND = True
except ImportError:
    sentinel_core_py = None
    HAS_CPP_PYBIND = False

app = FastAPI(
    title="NEXUS SENTINEL Analytical Backend",
    version="1.0.0",
    description="Lawful, educational intelligence analysis API with SENTINEL CORE C++20 integration.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("APP_URL", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


class GraphEdgeInput(BaseModel):
    source: str = Field(min_length=1)
    target: str = Field(min_length=1)
    relation_type: str = "linked"
    weight: float = Field(default=1.0, gt=0.0, le=10.0)


class GraphAnalyzeRequest(BaseModel):
    nodes: list[str]
    edges: list[GraphEdgeInput]
    path_start: str = ""
    path_end: str = ""


@app.get("/health")
def health():
    return {
        "service": "nexus-sentinel-fastapi",
        "cpp_pybind_loaded": HAS_CPP_PYBIND,
    }


@app.post("/api/v1/graph/analyze")
def analyze_graph(payload: GraphAnalyzeRequest):
    if not HAS_CPP_PYBIND:
        raise HTTPException(
            status_code=503,
            detail="sentinel_core_py extension not compiled in current Python environment",
        )
    graph = sentinel_core_py.SentinelGraph()
    for node_id in payload.nodes:
        graph.add_node(node_id)
    for edge in payload.edges:
        graph.add_edge(edge.source, edge.target, edge.relation_type, edge.weight)
    res = graph.analyze(payload.path_start, payload.path_end)
    return {
        "node_count": res.node_count,
        "edge_count": res.edge_count,
        "connected_components": res.connected_components,
        "density": res.density,
        "path_found": res.path_found,
        "shortest_path": res.shortest_path,
        "bridges": res.bridges,
    }


@app.post("/api/v1/evidence/hash-verify")
def hash_verify(content: str, expected_sha256: str):
    py_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()
    cpp_hash = sentinel_core_py.sha256_string(content) if HAS_CPP_PYBIND else py_hash
    return {
        "python_sha256": py_hash,
        "cpp_sha256": cpp_hash,
        "matches": py_hash == expected_sha256.lower() and cpp_hash == expected_sha256.lower(),
    }
