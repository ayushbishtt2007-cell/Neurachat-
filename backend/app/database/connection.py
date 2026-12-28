import sqlite3
import json
import logging
from typing import Any, Dict, List, Optional
from datetime import datetime
from app.config import DATABASE_PATH

logger = logging.getLogger(__name__)

def get_db_connection() -> sqlite3.Connection:
    """Creates a new SQLite connection with foreign keys enabled and row dictionary factory."""
    conn = sqlite3.connect(DATABASE_PATH, timeout=20.0)
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.row_factory = sqlite3.Row
    return conn

def init_db() -> None:
    """Initializes the database schema if tables do not exist."""
    conn = get_db_connection()
    cursor = conn.cursor()

    # 1. Conversations table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        model_name TEXT NOT NULL,
        is_fine_tuned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );
    """)

    # 2. Messages table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
        content TEXT NOT NULL,
        tokens_count INTEGER DEFAULT 0,
        model_used TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );
    """)

    # 3. Downloaded and Fine-Tuned Models registry
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS models_registry (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        hf_repo TEXT,
        model_type TEXT NOT NULL CHECK(model_type IN ('base', 'fine_tuned')),
        local_path TEXT NOT NULL,
        size_mb REAL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'ready',
        base_model_ref TEXT,
        created_at TEXT NOT NULL
    );
    """)

    # 4. Training Jobs table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS training_jobs (
        id TEXT PRIMARY KEY,
        job_name TEXT NOT NULL,
        base_model TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        epochs INTEGER NOT NULL,
        learning_rate REAL NOT NULL,
        batch_size INTEGER NOT NULL,
        grad_accum_steps INTEGER NOT NULL DEFAULT 1,
        max_seq_length INTEGER NOT NULL DEFAULT 512,
        lora_r INTEGER NOT NULL DEFAULT 8,
        lora_alpha INTEGER NOT NULL DEFAULT 16,
        lora_dropout REAL NOT NULL DEFAULT 0.05,
        status TEXT NOT NULL DEFAULT 'idle',
        current_epoch INTEGER DEFAULT 0,
        total_epochs INTEGER DEFAULT 1,
        current_step INTEGER DEFAULT 0,
        total_steps INTEGER DEFAULT 0,
        train_loss REAL DEFAULT 0.0,
        val_loss REAL DEFAULT 0.0,
        metrics_history TEXT,
        adapter_path TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT
    );
    """)

    # 5. Evaluations table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS evaluations (
        id TEXT PRIMARY KEY,
        eval_name TEXT NOT NULL,
        base_model TEXT NOT NULL,
        fine_tuned_model TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        metrics_summary TEXT,
        sample_results TEXT,
        created_at TEXT NOT NULL
    );
    """)

    # 6. Billing Accounts table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS billing_accounts (
        user_id TEXT PRIMARY KEY,
        tier TEXT NOT NULL DEFAULT 'standard',
        credit_balance_usd REAL NOT NULL DEFAULT 5.00,
        tokens_used_total INTEGER NOT NULL DEFAULT 0,
        tokens_remaining INTEGER NOT NULL DEFAULT 2500000,
        active_since TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );
    """)

    # Ensure default user account exists
    cursor.execute("""
    INSERT OR IGNORE INTO billing_accounts (user_id, tier, credit_balance_usd, tokens_used_total, tokens_remaining, active_since, updated_at)
    VALUES ('user_default', 'standard', 5.00, 0, 2500000, datetime('now'), datetime('now'));
    """)

    # 7. Payment Transactions table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS payment_transactions (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        amount_usd REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        item_type TEXT NOT NULL,
        item_name TEXT NOT NULL,
        payment_method TEXT NOT NULL,
        payment_provider TEXT NOT NULL DEFAULT 'online',
        status TEXT NOT NULL DEFAULT 'completed',
        customer_name TEXT DEFAULT 'Aarav',
        customer_email TEXT DEFAULT 'aarav@neurachat.ai',
        card_last4 TEXT DEFAULT '4242',
        utr_number TEXT,
        receipt_number TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    """)

    # Safely add utr_number column to existing payment_transactions tables
    pt_cols = [r["name"] for r in cursor.execute("PRAGMA table_info(payment_transactions)").fetchall()]
    if "utr_number" not in pt_cols:
        cursor.execute("ALTER TABLE payment_transactions ADD COLUMN utr_number TEXT;")
    cursor.execute("""
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_txns_utr
    ON payment_transactions(utr_number)
    WHERE utr_number IS NOT NULL AND utr_number != '';
    """)

    # 7b. Secure Signed Payment Orders table (prevents replay, expiry bypass & QR tampering)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS payment_orders (
        order_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT 'user_default',
        item_id TEXT NOT NULL,
        item_type TEXT NOT NULL,
        item_name TEXT NOT NULL,
        amount_inr REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        payee_vpa TEXT NOT NULL,
        qr_token_hash TEXT NOT NULL,
        qr_signature TEXT NOT NULL,
        utr_number TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        completed_at TEXT
    );
    """)
    cursor.execute("""
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_utr
    ON payment_orders(utr_number)
    WHERE utr_number IS NOT NULL AND utr_number != '';
    """)

    # 8. Users Authentication table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        avatar_url TEXT,
        tier TEXT NOT NULL DEFAULT 'standard',
        created_at TEXT NOT NULL
    );
    """)

    # Seed default user if not exists
    cursor.execute("""
    INSERT OR IGNORE INTO users (id, name, email, password_hash, avatar_url, tier, created_at)
    VALUES ('usr_default_aarav', 'Aarav Sharma', 'aarav@neurachat.ai', 'demo_pass_hash', '', 'standard', datetime('now'));
    """)

    # 9. Projects Workspaces table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        custom_instructions TEXT DEFAULT '',
        default_model TEXT DEFAULT 'Qwen/Qwen2.5-0.5B-Instruct',
        default_mode TEXT DEFAULT 'balanced',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );
    """)

    # 10. Persistent Long-Term Memory table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT 'usr_default_aarav',
        project_id TEXT DEFAULT NULL,
        category TEXT NOT NULL CHECK(category IN ('user_preference', 'learning_preference', 'instruction', 'project_info', 'important_fact', 'coding_style', 'ongoing_task', 'knowledge')),
        topic TEXT NOT NULL,
        content TEXT NOT NULL,
        importance_score REAL NOT NULL DEFAULT 0.5,
        source_conversation_id TEXT DEFAULT NULL,
        is_pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # Migration: Ensure conversations table has project_id column
    try:
        cursor.execute("ALTER TABLE conversations ADD COLUMN project_id TEXT DEFAULT NULL REFERENCES projects(id) ON DELETE SET NULL;")
    except Exception:
        pass  # Column already exists

    # Seed default workspace if not exists
    cursor.execute("""
    INSERT OR IGNORE INTO projects (id, name, description, custom_instructions, default_model, default_mode, created_at, updated_at)
    VALUES ('proj_default', 'General Workspace', 'Default personal AI sandbox for daily inquiries, research, and coding tasks.', '', 'Qwen/Qwen2.5-0.5B-Instruct', 'balanced', datetime('now'), datetime('now'));
    """)

    # 11. Documents Library table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        project_id TEXT DEFAULT 'proj_default',
        filename TEXT NOT NULL,
        file_type TEXT NOT NULL,
        file_size_kb REAL NOT NULL,
        char_count INTEGER NOT NULL,
        total_chunks INTEGER NOT NULL DEFAULT 0,
        preview TEXT NOT NULL,
        content TEXT NOT NULL,
        metadata TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # 12. Document Chunks (for Semantic RAG & Vector Indexing)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS document_chunks (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        project_id TEXT DEFAULT 'proj_default',
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        section_header TEXT DEFAULT '',
        page_number INTEGER DEFAULT 1,
        char_offset_start INTEGER DEFAULT 0,
        char_offset_end INTEGER DEFAULT 0,
        token_count_est INTEGER DEFAULT 0,
        embedding_json TEXT DEFAULT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );
    """)

    # Index for fast document chunk retrieval
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_chunks_doc_id ON document_chunks(document_id);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_chunks_project_id ON document_chunks(project_id);")

    # 13. Deep Research Reports table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS research_reports (
        id TEXT PRIMARY KEY,
        project_id TEXT DEFAULT 'proj_default',
        topic TEXT NOT NULL,
        subtopics_json TEXT NOT NULL,
        sources_json TEXT NOT NULL,
        report_markdown TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'completed',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # 14. MCP Servers table (Model Context Protocol integrations)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS mcp_servers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        transport_type TEXT NOT NULL CHECK(transport_type IN ('stdio', 'sse')),
        command TEXT DEFAULT '',
        args_json TEXT DEFAULT '[]',
        env_json TEXT DEFAULT '{}',
        url TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'disconnected',
        enabled INTEGER NOT NULL DEFAULT 1,
        discovered_tools_json TEXT DEFAULT '[]',
        discovered_resources_json TEXT DEFAULT '[]',
        discovered_prompts_json TEXT DEFAULT '[]',
        last_error TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );
    """)

    for col_stmt in [
        "ALTER TABLE mcp_servers ADD COLUMN discovered_resources_json TEXT DEFAULT '[]';",
        "ALTER TABLE mcp_servers ADD COLUMN discovered_prompts_json TEXT DEFAULT '[]';"
    ]:
        try:
            cursor.execute(col_stmt)
        except Exception:
            pass

    # 15. Tool Execution Audit Logs table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS tool_audit_logs (
        id TEXT PRIMARY KEY,
        tool_name TEXT NOT NULL,
        tool_source TEXT NOT NULL,
        mcp_server_id TEXT DEFAULT NULL,
        parameters_json TEXT NOT NULL,
        result_json TEXT NOT NULL,
        status TEXT NOT NULL,
        execution_time_ms REAL NOT NULL,
        approved_by_user INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        FOREIGN KEY (mcp_server_id) REFERENCES mcp_servers(id) ON DELETE SET NULL
    );
    """)

    # Seed built-in NeuraTools Local MCP Server (ready to sync/execute immediately)
    import sys
    from pathlib import Path
    local_mcp_script = str(Path(__file__).resolve().parent.parent / "services" / "tools" / "builtin_mcp_server.py")
    cursor.execute("""
    INSERT OR IGNORE INTO mcp_servers (id, name, transport_type, command, args_json, env_json, url, status, enabled, discovered_tools_json, discovered_resources_json, discovered_prompts_json, last_error, created_at, updated_at)
    VALUES (
        'mcp_neuratools_local',
        'NeuraTools Local MCP Server',
        'stdio',
        ?,
        ?,
        '{}',
        '',
        'disconnected',
        1,
        '[]',
        '[]',
        '[]',
        '',
        datetime('now'),
        datetime('now')
    );
    """, (sys.executable, json.dumps(["-u", local_mcp_script])))

    # Seed default sample MCP server configuration (disabled by default until user activates)
    cursor.execute("""
    INSERT OR IGNORE INTO mcp_servers (id, name, transport_type, command, args_json, env_json, url, status, enabled, discovered_tools_json, discovered_resources_json, discovered_prompts_json, last_error, created_at, updated_at)
    VALUES (
        'mcp_sample_fs',
        'Filesystem MCP Server (Sandboxed)',
        'stdio',
        'npx',
        '["-y", "@modelcontextprotocol/server-filesystem", "./sandbox"]',
        '{}',
        '',
        'disconnected',
        0,
        '[]',
        '[]',
        '[]',
        '',
        datetime('now'),
        datetime('now')
    );
    """)

    # 16. Multi-Agent Orchestrator Runs table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS agent_runs (
        id TEXT PRIMARY KEY,
        project_id TEXT DEFAULT 'proj_default',
        goal TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'auto',
        selected_agents_json TEXT NOT NULL,
        model_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'running',
        steps_json TEXT NOT NULL DEFAULT '[]',
        final_output TEXT DEFAULT '',
        total_latency_ms REAL DEFAULT 0,
        created_at TEXT NOT NULL,
        completed_at TEXT DEFAULT '',
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # 17. Generated Images Library table (Phase 8: AI Image Studio)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS generated_images (
        id TEXT PRIMARY KEY,
        project_id TEXT DEFAULT 'proj_default',
        prompt TEXT NOT NULL,
        enhanced_prompt TEXT DEFAULT '',
        provider TEXT NOT NULL,
        model_used TEXT NOT NULL,
        aspect_ratio TEXT NOT NULL DEFAULT '1:1',
        resolution TEXT NOT NULL DEFAULT '1024x1024',
        file_path TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'completed',
        error_message TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # 18. Voice Assistant Preferences table (Phase 8: Voice AI)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS voice_settings (
        user_id TEXT PRIMARY KEY,
        language TEXT NOT NULL DEFAULT 'en-US',
        voice_name TEXT DEFAULT '',
        speech_rate REAL NOT NULL DEFAULT 1.0,
        auto_speak INTEGER NOT NULL DEFAULT 1,
        vad_enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
    );
    """)

    cursor.execute("""
    INSERT OR IGNORE INTO voice_settings (user_id, language, voice_name, speech_rate, auto_speak, vad_enabled, updated_at)
    VALUES ('usr_default_aarav', 'en-US', '', 1.0, 1, 1, datetime('now'));
    """)

    # 19. Isolated Code Interpreter Executions table (Phase 9)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS code_executions (
        id TEXT PRIMARY KEY,
        project_id TEXT DEFAULT 'proj_default',
        code TEXT NOT NULL,
        status TEXT NOT NULL,
        stdout TEXT DEFAULT '',
        stderr TEXT DEFAULT '',
        error_message TEXT DEFAULT '',
        execution_time_ms REAL DEFAULT 0,
        artifacts_json TEXT DEFAULT '[]',
        sandbox_mode TEXT NOT NULL DEFAULT 'isolated_subprocess_ast',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # 20. Advanced Data Analysis Datasets table (Phase 9)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS data_analysis_datasets (
        id TEXT PRIMARY KEY,
        project_id TEXT DEFAULT 'proj_default',
        filename TEXT NOT NULL,
        file_type TEXT NOT NULL,
        raw_path TEXT NOT NULL,
        processed_path TEXT NOT NULL,
        row_count INTEGER DEFAULT 0,
        col_count INTEGER DEFAULT 0,
        columns_json TEXT DEFAULT '[]',
        summary_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # 21. Generated Analysis Charts table (Phase 9)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS analysis_charts (
        id TEXT PRIMARY KEY,
        dataset_id TEXT NOT NULL,
        chart_type TEXT NOT NULL,
        title TEXT NOT NULL,
        config_json TEXT DEFAULT '{}',
        file_path TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (dataset_id) REFERENCES data_analysis_datasets(id) ON DELETE CASCADE
    );
    """)

    # 22. Generated Downloadable Files table (Phase 10: PDF, DOCX, XLSX, PPTX, CSV, TXT, MD)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS generated_files (
        id TEXT PRIMARY KEY,
        project_id TEXT DEFAULT 'proj_default',
        title TEXT NOT NULL,
        filename TEXT NOT NULL,
        file_format TEXT NOT NULL,
        prompt TEXT DEFAULT '',
        file_path TEXT NOT NULL,
        file_size_kb REAL DEFAULT 0.0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # 23. Scheduled Background Tasks table (Phase 10)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS scheduled_tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT DEFAULT 'proj_default',
        name TEXT NOT NULL,
        task_type TEXT NOT NULL,
        prompt_or_target TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL DEFAULT 60,
        status TEXT NOT NULL DEFAULT 'paused',
        permission_granted INTEGER NOT NULL DEFAULT 0,
        model_id TEXT DEFAULT 'Qwen/Qwen2.5-0.5B-Instruct',
        last_run_at TEXT DEFAULT '',
        next_run_at TEXT DEFAULT '',
        last_status TEXT DEFAULT '',
        last_error TEXT DEFAULT '',
        run_count INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
    """)

    # 24. Scheduled Task Execution Logs table (Phase 10)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS scheduled_task_logs (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        status TEXT NOT NULL,
        output_summary TEXT DEFAULT '',
        error_message TEXT DEFAULT '',
        duration_ms REAL DEFAULT 0.0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES scheduled_tasks(id) ON DELETE CASCADE
    );
    """)

    # 25. User Sessions table (Phase 11: Real Token Lifecycle)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS user_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        user_agent TEXT DEFAULT '',
        ip_address TEXT DEFAULT '',
        expires_at TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    """)

    # 26. User Personalization Preferences table (Phase 11)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS user_preferences (
        user_id TEXT PRIMARY KEY,
        response_style TEXT NOT NULL DEFAULT 'balanced',
        response_length TEXT NOT NULL DEFAULT 'medium',
        preferred_language TEXT NOT NULL DEFAULT 'English',
        default_model TEXT NOT NULL DEFAULT 'Qwen/Qwen2.5-0.5B-Instruct',
        default_mode TEXT NOT NULL DEFAULT 'balanced',
        auto_extract_memory INTEGER NOT NULL DEFAULT 1,
        memory_retention_days INTEGER NOT NULL DEFAULT 0,
        theme TEXT NOT NULL DEFAULT 'dark',
        updated_at TEXT NOT NULL
    );
    """)

    cursor.execute("""
    INSERT OR IGNORE INTO user_preferences (
        user_id, response_style, response_length, preferred_language,
        default_model, default_mode, auto_extract_memory, memory_retention_days, theme, updated_at
    ) VALUES (
        'usr_default_aarav', 'balanced', 'medium', 'English',
        'Qwen/Qwen2.5-0.5B-Instruct', 'balanced', 1, 0, 'dark', datetime('now')
    );
    """)

    # 27. Security Audit Logs table (Phase 11)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS security_audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT DEFAULT '',
        event_type TEXT NOT NULL,
        detail TEXT NOT NULL,
        ip_address TEXT DEFAULT '',
        severity TEXT NOT NULL DEFAULT 'info',
        created_at TEXT NOT NULL
    );
    """)

    conn.commit()
    conn.close()
    logger.info("Database schema initialized successfully at %s", DATABASE_PATH)

