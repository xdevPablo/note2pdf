<div align="center">
  <a href="https://note2pdf-liard.vercel.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg" />
      <img alt="Note2PDF — Do caderno manuscrito ao Markdown estruturado e PDF A4" src="docs/assets/hero-dark.svg" width="100%" />
    </picture>
  </a>

  <br /><br />

  <p>
    <a href="https://note2pdf-liard.vercel.app"><img src="docs/assets/cta-demo.svg" alt="Testar Demo ao Vivo" height="46" /></a>
    &nbsp;&nbsp;
    <a href="https://note2pdf-liard.vercel.app"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/cta-example-dark.svg" /><source media="(prefers-color-scheme: light)" srcset="docs/assets/cta-example-light.svg" /><img src="docs/assets/cta-example-dark.svg" alt="Explorar Exemplo (Zero Cota)" height="46" /></picture></a>
  </p>

  <p>
    <a href="#funcionalidades">Funcionalidades</a> ·
    <a href="#tour-visual">Tour Visual</a> ·
    <a href="#demo-pública-vs-uso-local">Demo vs. Local</a> ·
    <a href="#arquitetura-e-segurança">Arquitetura</a> ·
    <a href="#como-rodar-localmente">Rodar Localmente</a>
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

<p align="center">
  <sub>
    Na tela inicial da demo, clique em <strong>"Testar com exemplo"</strong> para abrir imediatamente um caderno pronto de 2 páginas (Original, Revisada e exportação <code>.md</code> / PDF A4) sem enviar fotos nem gastar cota.
  </sub>
</p>

---

## Funcionalidades

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Upload em lote com compressão local</strong><br />
      Aceita <code>JPG</code>, <code>PNG</code> e <code>WebP</code> com redimensionamento automático no navegador (≤ <code>1600 px</code>) e reordenação por drag-and-drop ou setas.
    </td>
    <td width="50%" valign="top">
      <strong>Transcrição literal em Markdown (GFM)</strong><br />
      Suporte a <code>PT-BR</code> e <code>EN</code> preservando títulos, listas, checklists e tabelas, marcando trechos incertos como <code>[ilegível]</code> sem inventar conteúdo.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Revisão lado a lado</strong><br />
      Foto original com zoom (<code>50%</code>–<code>250%</code>), tira de miniaturas, atalhos <code>Alt + ← / →</code>, salto rápido entre <code>[ilegível]</code> e tema claro/escuro.
    </td>
    <td width="50%" valign="top">
      <strong>Revisão contextual opcional com IA</strong><br />
      Refina página a página ou em lote sequencial cancelável, separando <strong>Original</strong> e <strong>Revisada</strong> com resumo de inferências e restauração de snapshot.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Exportação imediata (<code>.md</code> e PDF A4)</strong><br />
      Copie o Markdown consolidado, baixe <code>.md</code> ou imprima em PDF A4 branco e preto com quebra de página opcional entre folhas.
    </td>
    <td width="50%" valign="top">
      <strong>Exemplo zero-cota e proteção de sessão</strong><br />
      Botão <strong>"Testar com exemplo"</strong> (2 páginas offline) e confirmação <code>beforeunload</code> para evitar perda acidental na fila ou revisão.
    </td>
  </tr>
</table>

---

## Tour visual

### 1. Transcrição literal lado a lado (`Original`)

Foto com zoom e tira de miniaturas (`Alt + ← / →`) à esquerda; editor Markdown GFM e prévia com marcações `[ilegível]` destacadas à direita.

![Tela de revisão lado a lado — aba Original com destaque de trechos ilegíveis e tira de miniaturas](docs/assets/review-original.png)

### 2. Revisão contextual com IA (`Revisada`)

Aba **Revisada** separada da original com resumo de inferências, tabela e checklist estruturados e controles de exportação no rodapé.

![Tela de revisão — aba Revisada com tabela SLO, checklist e controles de exportação](docs/assets/review-refined.png)

### 3. Exportação editorial em PDF A4

Impressão via `@media print` sempre em papel branco com tinta preta — independente do tema escuro da interface — com quebra de página opcional.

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

## Arquitetura e Segurança

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/architecture-light.svg" />
    <img alt="Arquitetura e fluxo de segurança do Note2PDF" src="docs/assets/architecture-dark.svg" width="100%" />
  </picture>
</p>

- **Stateless de ponta a ponta:** nenhum banco de documentos ou storage persistente; fotos e edições existem apenas na aba ativa e trafegam em memória nas rotas de API.
- **Guarda `fail-closed` em produção:** com `PUBLIC_DEMO_MODE=true` em `NODE_ENV=production`, a borda retorna `503` se Upstash/KV ou Turnstile real não estiverem configurados (rejeitando chaves de teste da Cloudflare).
- **Validação antes da cota:** pré-checagem síncrona, teto em streaming (`readBoundedMultipartFormData`) e conferência de `FormData`, MIME e *magic bytes* (`JPG`/`PNG`/`WebP`) rodam antes de consumir Turnstile/Redis.
- **Mitigação de prompt injection e XSS:** headers HTTP + CSP em `next.config.ts`, bloqueio de `<img>` remotas e links restritos a `https:`, `http:` e `mailto:` em `print-document.tsx`.
- **BYOK efêmero e isolado:** no fallback `429`, a chave informada via `x-gemini-api-key` fica só em memória/`sessionStorage`, nunca é logada e usa bucket diário secundário (`PUBLIC_DEMO_MAX_BYOK_PER_DAY`).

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
