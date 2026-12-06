# Tarefa Atual

**Objetivo Atual:** Auditoria e hardening de segurança/concorrência do `PUBLIC_DEMO_MODE` concluídos e validados ponta a ponta (200 OK, 429 e CSP limpa) para deploy na Vercel.
**Checklist (Concluído / Pendente):**
- [x] Borda `fail-closed` em produção (Turnstile real obrigatório + Upstash + teto secundário BYOK 30/24h por escopo + IP via `net.isIP` + fix `TTL=0`)
- [x] Streaming cap contra `Transfer-Encoding: chunked`, pré-checagem de borda, `FormData` estrito e hardening de prompts (`fileName`/delimitadores)
- [x] Correção de corridas no Turnstile single-use (reload após `onerror`, epoch, sem duplo `reset`), double-click e BYOK em voo / sem `sessionStorage`
- [x] Hardening de Markdown (sem `<img>` remoto, links só `http(s):`/`mailto:`), headers HTTP + CSP em `next.config.ts` e `.gitignore` (`.env*`)
- [x] Validação: `test` (86/86), `typecheck`, `lint`, `build`, `.next/static/` sem segredos + teste real de Turnstile/Upstash (`200`/`429`/CSP)
**Arquivos em Foco / Tocados:** `.gitignore`, `next.config.ts`, `src/app/api/{transcribe,refine}/route.ts`, `src/infra/{public-demo-config,public-demo-guard,rate-limiter,gemini-client,public-demo.test}.ts`, `src/modules/transcription/{validation,refine-prompt,validation.test}.ts`, `src/modules/workspace/{turnstile-client,byok-storage,note2pdf-workspace,print-document,public-demo-client.test}.{ts,tsx}`, `docs/{ARCHITECTURE,CURRENT_TASK}.md`
**Próximo Passo:** Revisar o diff no terminal, realizar o commit sugerido, configurar as env vars de produção na Vercel (`PUBLIC_DEMO_MODE=true`, Upstash, Turnstile real + `TURNSTILE_ALLOWED_HOSTNAMES`, `GEMINI_API_KEY`, `NEXT_PUBLIC_GITHUB_REPO_URL`) e publicar o deploy.
**Pendências:** Nenhuma (nenhum comando Git executado pelo agente).
