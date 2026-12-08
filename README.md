<div align="center">
  <a href="https://note2pdf-liard.vercel.app">
    <img src="src/app/icon.svg" alt="Note2PDF logo" width="60" height="60" />
  </a>

  <h1>Note2PDF</h1>

  <p>
    Transforme fotos de anotações manuscritas em <strong>Markdown estruturado (GFM)</strong> e <strong>PDF formatado em A4</strong>, com revisão lado a lado e refinamento contextual opcional com IA.
  </p>

  <p>
    <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js_16-0f172a?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" /></a>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React_19-0f172a?style=flat-square&logo=react&logoColor=61dafb" alt="React 19" /></a>
    <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-0f172a?style=flat-square&logo=typescript&logoColor=3178c6" alt="TypeScript" /></a>
    <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS_4-0f172a?style=flat-square&logo=tailwindcss&logoColor=38bdf8" alt="Tailwind CSS 4" /></a>
    <a href="https://vitest.dev/"><img src="https://img.shields.io/badge/Vitest-0f172a?style=flat-square&logo=vitest&logoColor=6e9f18" alt="Vitest" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/MIT-0f172a?style=flat-square&logo=opensourceinitiative&logoColor=22c55e" alt="Licença MIT" /></a>
  </p>

  <p>
    <a href="https://note2pdf-liard.vercel.app">
      <img src="https://img.shields.io/badge/Testar_Demo_ao_Vivo_%E2%86%92-2563eb?style=for-the-badge" alt="Testar Demo ao Vivo" />
    </a>
  </p>

  <p>
    <a href="#tour-visual-do-caderno-ao-pdf-a4">Tour Visual</a> ·
    <a href="#demo-pública-vs-uso-local">Demo vs. Local</a> ·
    <a href="#arquitetura-e-segurança">Arquitetura e Segurança</a> ·
    <a href="#como-rodar-localmente">Rodar Localmente</a>
  </p>

  <p>
    <sub>
      Na tela inicial da demo, clique em <strong>"Testar com exemplo"</strong> para abrir imediatamente um caderno pronto de 2 páginas (Original, Revisada e exportação <code>.md</code> / PDF A4) sem enviar fotos nem gastar cota.
    </sub>
  </p>
</div>

<p align="center">
  <a href="https://note2pdf-liard.vercel.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/home-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="docs/assets/home-light.png" />
      <img alt="Note2PDF — Tela inicial no modo público" src="docs/assets/home-dark.png" width="100%" />
    </picture>
  </a>
</p>

---

## Tour visual (do caderno ao PDF A4)

### 1. Revisão lado a lado — transcrição literal (`Original`)

A foto original permanece à esquerda com controles de zoom (`50%`–`250%`, `Ajustar`) e tira de miniaturas no rodapé (`Alt + ← / →`). À direita, o editor Markdown GFM e a prévia formatada mantêm a transcrição fiel na aba **Original**, destacando trechos incertos como `[ilegível]` sem inventar conteúdo.

![Tela de revisão lado a lado — aba Original com destaque de trechos ilegíveis e tira de miniaturas](docs/assets/review-original.png)

### 2. Revisão contextual opcional — aba `Revisada`

Ao acionar o refinamento contextual, a IA reavalia foto e texto juntos para estimar marcações `[ilegível]` e organizar tabelas, listas e checklists. A versão **Revisada** fica separada da **Original**, acompanhada do resumo de inferências/ajustes e das ações diretas de cópia, download `.md` e impressão em PDF.

![Tela de revisão — aba Revisada com tabela SLO, checklist e controles de exportação](docs/assets/review-refined.png)

### 3. Exportação editorial em PDF A4

A impressão (`@media print`) gera um documento A4 sempre em papel branco com tinta preta — independentemente do tema ativo na interface — com suporte opcional a quebra de página entre folhas.

![Prévia de impressão em PDF A4 branco e preto](docs/assets/export-pdf-a4.png)

---

## Demo Pública vs. Uso Local

O mesmo código opera em dois modos controlados pela variável `PUBLIC_DEMO_MODE`:

| Aspecto | Uso Local (`PUBLIC_DEMO_MODE=false`) | Demo Pública (`PUBLIC_DEMO_MODE=true`) |
| :--- | :--- | :--- |
| **Páginas por lote** | Até **10 páginas** | Até **3 páginas** |
| **Tamanho de payload** | Até **4 MB/imagem** e **15 MB/lote** | Até **~3,8 MB** (`4_000_000` bytes) no total |
| **Verificação anti-bot** | Desativada | **Cloudflare Turnstile** *single-use* por requisição (`/api/transcribe` e cada página de `/api/refine`) |
| **Rate limit diário por IP** | Desativado (sem Redis obrigatório) | **Upstash Redis REST** (janela de 24h, script Lua atômico + hash SHA-256 do IP) |
| **Chave Gemini / Fallback `429`** | `GEMINI_API_KEY` própria em `.env.local` | Cota compartilhada; ao receber `429`, modal sob demanda permite **BYOK** (`x-gemini-api-key`) com bucket diário isolado de proteção (`30/24h` por escopo) |
| **Botão "Testar com exemplo"** | Disponível (2 páginas estáticas, zero cota) | Disponível (2 páginas estáticas, zero cota) |

---

## Funcionalidades principais

- **Upload em lote com compressão local:** aceita `JPG`, `PNG` e `WebP` com redimensionamento automático no navegador via Canvas (lado maior até `1600 px` e compressão progressiva) e reordenação das páginas por drag-and-drop ou setas.
- **Transcrição literal em Markdown (GFM):** suporte a `PT-BR` e `EN`, preservando títulos, listas, checklists, citações e tabelas via resposta JSON estruturada do Gemini e marcando trechos incertos como `[ilegível]` sem inventar texto.
- **Revisão lado a lado:** visualizador da foto com zoom (`50%`–`250%` e `Ajustar`), tira de miniaturas, modos `Dividido` / `Editor` / `Documento`, atalhos de teclado (`Alt + ← / →`), salto rápido entre marcações `[ilegível]` e tema claro/escuro.
- **Revisão contextual opcional com IA:** executada página a página (`POST /api/refine`) ou em lote sequencial cancelável, mantendo separadas as abas **Original** e **Revisada**, com painel de inferências/ajustes e restauração do snapshot da IA.
- **Modo exemplo zero-cota:** botão **"Testar com exemplo"** na Home carrega 2 páginas prontas (`public/demo/`) para testar toda a experiência de revisão e exportação sem enviar fotos nem consumir API.
- **Exportação imediata:** cópia do Markdown consolidado, download em `.md` e impressão/salvamento em **PDF A4** branco e preto com quebra de página opcional entre folhas.
- **Proteção contra perda acidental:** confirmação nativa do navegador (`beforeunload`) sempre que houver fotos na fila, transcrição em andamento ou páginas abertas em revisão.

---

## Arquitetura e Segurança

```mermaid
flowchart TD
  Browser["Navegador (compressão até 1600px + Turnstile single-use)"]
  Api["Next.js API Routes (pré-checagem + streaming cap + validação de magic bytes)"]
  Turnstile["Cloudflare Turnstile (siteverify)"]
  Redis["Upstash Redis REST (hash SHA-256 de IP)"]
  Gemini["Google Gemini API (JSON estruturado, timeout 45s)"]

  Browser -->|"POST /api/transcribe · /api/refine"| Api
  Api -.->|"modo público"| Turnstile
  Api -.->|"modo público"| Redis
  Api -->|"chamada server-side"| Gemini
```

- **Arquitetura stateless:** não há banco de dados de documentos nem storage persistente — imagens, transcrições e edições vivem apenas em memória durante a sessão na aba e trafegam em memória nas rotas de API (`Cache-Control: no-store`).
- **Guarda `fail-closed` em produção:** quando `PUBLIC_DEMO_MODE=true` em `NODE_ENV=production`, a borda recusa requisições (`503`) se Upstash/KV ou Cloudflare Turnstile real não estiverem configurados (rejeitando inclusive chaves de teste da Cloudflare e mantendo proteção também no fluxo BYOK).
- **Teto de payload em streaming e validação estrita:** leitura incremental do corpo multipart (`readBoundedMultipartFormData`) interrompe requisições acima do limite mesmo sob `Transfer-Encoding: chunked` sem `Content-Length`, seguida de validação estrita de campos `FormData`, MIME e *magic bytes* (`JPG`/`PNG`/`WebP`) antes de consumir cota.
- **Mitigação de prompt injection e XSS:** headers HTTP + `Content-Security-Policy` em `next.config.ts`, bloqueio de imagens remotas no Markdown (`<img>` omitidas) e permissão restrita de links (`https:`, `http:` e `mailto:`) em `print-document.tsx`, além de sanitização de nomes de arquivo e delimitadores de prompt.
- **Chave BYOK efêmera e sem logs:** `GEMINI_API_KEY` fica isolada no servidor; no fallback `429` da demo pública, a chave informada pelo visitante (`x-gemini-api-key`) permanece apenas em memória/`sessionStorage` da aba ativa, nunca é registrada em logs e usa bucket secundário isolado no Redis.

> Para estrutura de pastas e registro de decisões técnicas, consulte [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

---

## Stack & Qualidade

- **Framework / Runtime:** Next.js 16 (App Router), React 19, TypeScript (`strict`), Node.js 24
- **Interface e Markdown:** Tailwind CSS 4, `@tailwindcss/typography`, `react-markdown`, `remark-gfm`, `lucide-react`
- **IA (Server-Side):** Google Gemini Flash via `@google/genai`
- **Proteção da Demo Pública (zero SDK extra):** Upstash Redis REST (`fetch` nativo + script Lua atômico) e Cloudflare Turnstile (`fetch` nativo via `siteverify`)
- **Testes e Qualidade:** suíte automatizada com **Vitest** (validação de borda, *magic bytes*, streaming cap, refinamento, utilitários de workspace, tema e guarda de modo público), ESLint (`eslint-config-next`) e verificação estrita de tipos (`tsc --noEmit`)

---

## Como rodar localmente

### Pré-requisitos

- **Node.js 24+** e `npm`
- Uma chave da API **Google Gemini** gerada no [Google AI Studio](https://aistudio.google.com/apikey)

### Quickstart (4 passos)

1. **Clone o repositório e instale as dependências:**

   ```bash
   git clone https://github.com/xdevPablo/note2pdf.git
   cd note2pdf
   npm install
   ```

2. **Crie `.env.local` a partir do `.env.example`:**

   ```bash
   # macOS / Linux
   cp .env.example .env.local
   ```

   ```powershell
   # Windows (PowerShell)
   Copy-Item .env.example .env.local
   ```

   Preencha sua chave da API em `.env.local`:

   ```dotenv
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```

   > `GEMINI_MODEL` é opcional e segue o padrão do `.env.example` (`gemini-3.5-flash-lite`; se a variável for omitida do ambiente, o fallback interno no código é `gemini-2.5-flash`). Com `PUBLIC_DEMO_MODE=false` (ou ausente), o app roda localmente sem Turnstile nem rate limit.

3. **Inicie o servidor de desenvolvimento:**

   ```bash
   npm run dev
   ```

4. **Acesse** [http://localhost:3000](http://localhost:3000).

### Deploy próprio na Vercel

Para hospedar uma instância pública própria na Vercel, importe o repositório [xdevPablo/note2pdf](https://github.com/xdevPablo/note2pdf), configure `GEMINI_API_KEY` e — caso deseje ativar os limites compartilhados da demo — defina `PUBLIC_DEMO_MODE=true` junto com Upstash Redis REST e Cloudflare Turnstile.

<details>
<summary><strong>Referência completa de variáveis de ambiente (produção / Demo Pública)</strong></summary>

<br />

| Variável | Obrigatória | Padrão | Descrição |
| :--- | :---: | :--- | :--- |
| `GEMINI_API_KEY` | Sim | — | Chave server-side do Google AI Studio (nunca exposta ao cliente). |
| `GEMINI_MODEL` | Não | `gemini-3.5-flash-lite` (`.env.example`) | Modelo Gemini utilizado nas rotas `/api/transcribe` e `/api/refine` (fallback interno se omitida: `gemini-2.5-flash`). |
| `PUBLIC_DEMO_MODE` | Não | `false` | Defina `true` para ativar limites de 3 páginas / `4_000_000` bytes, Turnstile, rate limit por IP e modal BYOK em `429`. |
| `UPSTASH_REDIS_REST_URL` | Produção (`PUBLIC_DEMO_MODE=true`) | — | URL REST do banco Upstash Redis. Aceita fallback automático para `KV_REST_API_URL` (integração Vercel KV/Upstash). |
| `UPSTASH_REDIS_REST_TOKEN` | Produção (`PUBLIC_DEMO_MODE=true`) | — | Token Bearer REST do Upstash Redis. Aceita fallback automático para `KV_REST_API_TOKEN`. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Produção (`PUBLIC_DEMO_MODE=true`) | — | Site key pública do widget Cloudflare Turnstile (chaves de teste são rejeitadas em produção). |
| `TURNSTILE_SECRET_KEY` | Produção (`PUBLIC_DEMO_MODE=true`) | — | Secret key server-side do Cloudflare Turnstile usada no endpoint `siteverify`. |
| `TURNSTILE_ALLOWED_HOSTNAMES` | Recomendada em produção | `[]` | Lista separada por vírgula dos hostnames válidos retornados pelo `siteverify` (ex.: `note2pdf-liard.vercel.app`). |
| `PUBLIC_DEMO_MAX_TRANSCRIBES_PER_DAY` | Não | `1` (`.env.example`) / `3` (código) | Limite diário compartilhado de transcrições por IP em janela de 24h. |
| `PUBLIC_DEMO_MAX_REFINES_PER_DAY` | Não | `3` | Limite diário compartilhado de revisões contextuais com IA por IP em janela de 24h. |
| `PUBLIC_DEMO_MAX_BYOK_PER_DAY` | Não | `30` | Teto diário de proteção por IP e escopo (`transcribe` / `refine`) ao usar chave própria via `x-gemini-api-key`. |
| `NEXT_PUBLIC_GITHUB_REPO_URL` | Não | — | URL do repositório (ex.: `https://github.com/xdevPablo/note2pdf`) exibida no modal de cota atingida para incentivar execução local sem limites. |

</details>

### Scripts disponíveis

| Comando | Descrição |
| :--- | :--- |
| `npm run dev` | Inicia o servidor Next.js em modo desenvolvimento |
| `npm run build` | Gera o build de produção |
| `npm run start` | Executa o servidor de produção após o build |
| `npm test` | Executa a suíte de testes unitários com Vitest (`vitest run`) |
| `npm run test:watch` | Executa o Vitest em modo observação contínua |
| `npm run typecheck` | Valida tipos com TypeScript (`tsc --noEmit`) |
| `npm run lint` | Executa o ESLint no projeto |

---

## Licença

Distribuído sob a licença **MIT**. Consulte o arquivo [LICENSE](./LICENSE) para mais detalhes.
