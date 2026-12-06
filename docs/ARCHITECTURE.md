# Arquitetura do Projeto

> Manter este documento em **no máximo 1 página**. Atualize apenas quando houver mudança estrutural relevante (via `/handoff`).

## 1. Stack
- **Linguagem / Runtime:** TypeScript / Node.js 24
- **Framework:** Next.js (App Router) + Tailwind CSS (`@tailwindcss/typography`)
- **Banco de Dados / Storage:** Nenhum no uso local; opcionalmente Upstash Redis REST (`fetch` nativo) apenas quando `PUBLIC_DEMO_MODE=true`
- **IA / Transcrição:** Gemini Flash via `@google/genai` (`GEMINI_API_KEY` e `GEMINI_MODEL` em `.env.local`)
- **Proteção de Demo Pública (Opcional):** `PUBLIC_DEMO_MODE=true` ativa limite de 3 páginas / `4_000_000` bytes (~3,81 MiB), rate limit diário por IP (Upstash REST / fallback `KV_REST_API_*`), Cloudflare Turnstile single-use (`fetch` nativo) e BYOK sob demanda (`x-gemini-api-key`)
- **Testes / Qualidade:** Vitest, ESLint, TypeScript (`strict`)
- **Gerenciador de Pacotes:** `npm`

## 2. Estrutura de Pastas
```text
src/
├── app/            # Rotas, entrypoints, API routes e composição
├── modules/        # Domínios de negócio isolados (transcription, workspace)
├── shared/         # Utilitários, tipos e erros padronizados
└── infra/          # Integrações externas (gemini-client, public-demo-config, rate-limiter, turnstile-verifier, public-demo-guard)
```

## 3. Fluxo de Dados
1. **Entrada (Transcrição):** 1 a 10 fotos (ou até 3 fotos / `4_000_000` bytes quando `PUBLIC_DEMO_MODE=true`) redimensionadas no cliente enviadas via `POST /api/transcribe` (`multipart/form-data`) → pré-checagem de borda + leitura em streaming com teto rígido de bytes (`readBoundedMultipartFormData`) + validação estrita de `FormData`, MIME, *magic bytes*, quantidade e tamanho antes da guarda pública.
2. **Revisão Contextual Opcional:** Na tela de Revisão, o usuário pode acionar `POST /api/refine` (`multipart/form-data`, 1 página por requisição; lote sequencial cancelável no cliente) enviando a foto comprimida + o Markdown original da página para estimar termos `[ilegível]` apoiados na imagem/contexto e estruturar o Markdown.
3. **Guarda de Modo Público (Opcional):** Quando `PUBLIC_DEMO_MODE=true`, `page.tsx` propaga a configuração pública segura (sem segredos) ao workspace; o cliente emite token single-use do Turnstile antes de cada `/api/transcribe` e de cada página em `/api/refine`; o servidor valida `siteverify` e aplica rate limit diário por IP (hash SHA-256 via `net.isIP`) no Upstash REST — usando bucket secundário isolado (`30/24h` por escopo, `PUBLIC_DEMO_MAX_BYOK_PER_DAY`) quando o visitante informa chave própria (`x-gemini-api-key`) via modal sob demanda de `429`. Headers HTTP + CSP em `next.config.ts` e sanitização estrita de links/imagens em `print-document.tsx` protegem o cliente. Há também botão **"Testar com exemplo"** (2 páginas estáticas em `public/demo/`, zero cota).
4. **Processamento:** casos de uso em `modules/transcription/` (`transcribe-pages.ts`, `refine-page.ts`) orquestram prompts estruturados e normalização de saída sem acoplamento ao framework.
5. **Integrações:** chamadas ao Gemini Flash encapsuladas em `infra/gemini-client.ts` com modelo via `GEMINI_MODEL` (fallback `gemini-2.5-flash`), suporte opcional a `apiKeyOverride` e timeout de 45s.
6. **Saída:** estado por página em `modules/workspace/` mantém separadas a versão **Original** e a **Revisada por IA** (com resumo de inferências/ajustes), refletindo automaticamente a versão ativa no documento consolidado, download `.md` e PDF (`@media print`).

## 4. Convenções
- **Nomenclatura:** `kebab-case` para arquivos, `camelCase` para funções/variáveis, `PascalCase` para tipos/componentes.
- **Contratos:** validar toda entrada externa na borda; erros HTTP padronizados (`{ error: { code, message } }`).
- **Testes:** cobrir regras críticas e regressões com Vitest antes de concluir a tarefa.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`, `test:`).
- **Proibições:** não adicionar dependências sem aprovação; não duplicar lógica de negócio em route handlers; nunca expor `GEMINI_API_KEY` no cliente.

## 5. Decisões Técnicas
| Data | Decisão | Motivo | Trade-off |
| :--- | :--- | :--- | :--- |
| 2026-12-05 | Gemini Flash via API server-side | Alta precisão em letra cursiva já estruturada em Markdown no free tier | Requer internet e respeitar cota da API |
| 2026-12-05 | PDF via `@media print` | Zero infraestrutura de Chromium/WeasyPrint no MVP | Pequenas variações entre navegadores |
| 2026-12-05 | Arquitetura stateless (sem auth/DB) | Entregar fluxo principal rápido sem overengineering | Sem histórico persistido em nuvem na v1 |
| 2026-12-05 | `POST /api/refine` 1 pág./req + lote sequencial no cliente | Mais precisão contextual, progresso imediato, cancelamento e resiliência contra `429`/timeout | Lotes grandes levam alguns segundos extras pela pausa entre páginas |
| 2026-12-06 | `PUBLIC_DEMO_MODE` via `fetch` nativo + hardening de borda/CSP | Viabiliza demo pública na Vercel com zero novas dependências, proteção contra chunked DoS/prompt-exfiltration e sem alterar uso local ilimitado | Requer configurar Upstash e Turnstile real em produção (`fail-closed` para ambos em `NODE_ENV=production`, inclusive com BYOK) |
