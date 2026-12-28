import psutil
import logging
from typing import Dict, Any

logger = logging.getLogger(__name__)

_cached_hw = None

def get_hardware_info() -> Dict[str, Any]:
    """Detects system hardware: CPU cores, RAM, CUDA availability, and GPU specs."""
    global _cached_hw
    if _cached_hw is not None:
        # Update dynamic RAM fields only
        vm = psutil.virtual_memory()
        _cached_hw["ram_available_gb"] = round(vm.available / (1024 ** 3), 2)
        return _cached_hw

    is_cuda = False
    device_name = "cpu"
    gpu_name = None
    total_vram_gb = None
    allocated_vram_gb = None

    try:
        import torch
        is_cuda = torch.cuda.is_available()
        device_name = "cuda" if is_cuda else "cpu"
        if is_cuda:
            gpu_name = torch.cuda.get_device_name(0)
            vram_bytes = torch.cuda.get_device_properties(0).total_memory
            total_vram_gb = round(vram_bytes / (1024 ** 3), 2)
            allocated_vram_gb = round(torch.cuda.memory_allocated(0) / (1024 ** 3), 2)
    except Exception as e:
        logger.warning("CUDA check skipped or failed: %s", e)

    virtual_mem = psutil.virtual_memory()
    ram_total_gb = round(virtual_mem.total / (1024 ** 3), 2)
    ram_available_gb = round(virtual_mem.available / (1024 ** 3), 2)
    cpu_cores = psutil.cpu_count(logical=True) or 4

    _cached_hw = {
        "device": device_name,
        "is_cuda": is_cuda,
        "gpu_name": gpu_name,
        "total_vram_gb": total_vram_gb,
        "allocated_vram_gb": allocated_vram_gb,
        "ram_total_gb": ram_total_gb,
        "ram_available_gb": ram_available_gb,
        "cpu_cores": cpu_cores,
        "recommended_batch_size": 2 if is_cuda and total_vram_gb and total_vram_gb >= 6 else 1,
        "recommended_max_seq_len": 1024 if is_cuda else 512
    }
    return _cached_hw

