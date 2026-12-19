"""Regressões do cache de estatísticas de uso (tela de perfil)."""
from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

import opennexus_usage


def _fake_result() -> dict:
    return {
        'ok': True, 'available': True, 'note': '',
        'totals': {}, 'streak': {}, 'heatmap': [], 'models': [],
    }


def test_slow_compute_does_not_invalidate_its_own_cache(tmp_path: Path, monkeypatch) -> None:
    """Um compute mais lento que o TTL não pode fazer o próximo clique recomputar tudo."""
    db = tmp_path / "opencode.db"
    db.write_bytes(b"x")
    clock = {"t": 1000.0}
    calls = {"n": 0}

    monkeypatch.setattr(opennexus_usage.time, "monotonic", lambda: clock["t"])
    monkeypatch.setattr(opennexus_usage, "_find_db", lambda: db)
    monkeypatch.setattr(opennexus_usage, "_cache_file", lambda: tmp_path / "cache" / "usage_stats.json")
    monkeypatch.setattr(opennexus_usage, "_CACHE_DATA", None)
    monkeypatch.setattr(opennexus_usage, "_CACHE_TS", 0.0)
    monkeypatch.setattr(opennexus_usage, "_CACHE_SIG", None)

    def slow_compute() -> dict:
        calls["n"] += 1
        clock["t"] += opennexus_usage._CACHE_TTL + 5.0  # compute demorou mais que o TTL
        return _fake_result()

    monkeypatch.setattr(opennexus_usage, "_compute", slow_compute)

    first = opennexus_usage.stats()
    second = opennexus_usage.stats()

    assert calls["n"] == 1  # o segundo veio do cache
    assert second == first


def test_disk_cache_serves_after_restart(tmp_path: Path, monkeypatch) -> None:
    """Depois de reiniciar o app (memória zerada), o cache em disco responde na hora."""
    db = tmp_path / "opencode.db"
    db.write_bytes(b"x")
    cache_file = tmp_path / "cache" / "usage_stats.json"

    monkeypatch.setattr(opennexus_usage, "_find_db", lambda: db)
    monkeypatch.setattr(opennexus_usage, "_cache_file", lambda: cache_file)
    monkeypatch.setattr(opennexus_usage, "_CACHE_DATA", None)
    monkeypatch.setattr(opennexus_usage, "_CACHE_TS", 0.0)
    monkeypatch.setattr(opennexus_usage, "_CACHE_SIG", None)
    monkeypatch.setattr(opennexus_usage, "_compute", _fake_result)

    first = opennexus_usage.stats()
    assert cache_file.is_file()

    # Simula reinício: memória zerada, disco intacto.
    monkeypatch.setattr(opennexus_usage, "_CACHE_DATA", None)
    monkeypatch.setattr(opennexus_usage, "_CACHE_TS", 0.0)
    monkeypatch.setattr(opennexus_usage, "_CACHE_SIG", None)

    second = opennexus_usage.stats()
    assert second == first
