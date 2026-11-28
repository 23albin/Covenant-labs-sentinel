cmake_minimum_required(VERSION 3.16)
project(sentinel_core VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(sentinel_core STATIC
    src/sentinel_core.cpp
)
target_include_directories(sentinel_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)

add_executable(sentinel_core_cli
    src/cli_main.cpp
)
target_link_libraries(sentinel_core_cli PRIVATE sentinel_core)

enable_testing()
add_executable(test_sentinel_core
    tests/test_sentinel_core.cpp
)
target_link_libraries(test_sentinel_core PRIVATE sentinel_core)
add_test(NAME SentinelCoreUnitTests COMMAND test_sentinel_core)

option(BUILD_PYTHON_BINDINGS "Build pybind11 Python extension module" ON)
if(BUILD_PYTHON_BINDINGS)
    find_package(pybind11 CONFIG QUIET)
    if(pybind11_FOUND)
        pybind11_add_module(sentinel_core_py src/pybind_module.cpp)
        target_link_libraries(sentinel_core_py PRIVATE sentinel_core)
    else()
        message(WARNING "pybind11 not found; skipping sentinel_core_py target. CLI binary sentinel_core_cli will still build.")
    endif()
endif()
