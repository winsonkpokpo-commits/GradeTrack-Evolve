from app.core.config import get_settings


def test_backend_prefers_server_only_supabase_variables(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://server.supabase.co/")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "publishable-server-key")
    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_URL", "https://frontend.supabase.co")
    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "frontend-anon-key")

    settings = get_settings()

    assert settings.supabase_url == "https://server.supabase.co"
    assert settings.supabase_anon_key == "publishable-server-key"


def test_backend_keeps_legacy_frontend_variable_compatibility(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.delenv("SUPABASE_ANON_KEY", raising=False)
    monkeypatch.delenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_URL", "https://legacy.supabase.co")
    monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "legacy-anon-key")

    settings = get_settings()

    assert settings.supabase_url == "https://legacy.supabase.co"
    assert settings.supabase_anon_key == "legacy-anon-key"
