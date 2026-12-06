# Note2PDF

Aplicação web para transformar fotos de anotações manuscritas em **Markdown estruturado** e **PDF formatado em A4**, com revisão lado a lado e etapa opcional de refinamento contextual com IA.

---

## Funcionalidades

- **Upload em lote com otimização local:** aceite de 1 a 10 fotos (`JPG`, `PNG` ou `WebP`, até 4 MB por imagem e 15 MB por lote), com redimensionamento automático no navegador (máx. 1600 px) e reordenação por drag-and-drop ou setas.
- **Transcrição fiel em Markdown (GFM):** suporte a `PT-BR` e `EN`, preservando títulos, listas, checklists, citações e tabelas, e sinalizando trechos incertos como `[ilegível]` sem inventar conteúdo.
- **Revisão lado a lado:** visualize a foto original com controles de zoom enquanto edita o Markdown e acompanha a prévia em tempo real; navegue entre páginas (`Alt + ← / →`), salte direto para marcações `[ilegível]` e alterne entre tema claro e escuro.
- **Revisão contextual opcional com IA:** reavalie uma página ou o lote sequencialmente (com cancelamento e retomada) combinando a imagem e o texto literal para estimar termos `[ilegível]` e melhorar a estrutura do Markdown, preservando a versão **Original** separada da **Revisada** (com resumo de inferências e restauração de snapshot).
- **Exportação imediata:** copie o Markdown consolidado, baixe o arquivo `.md` ou imprima/salve em **PDF A4** (sempre em papel branco com tinta preta e quebra de página opcional entre folhas).
- **Proteção contra perda acidental:** confirmação nativa do navegador (`beforeunload`) sempre que houver fotos na fila, transcrição em andamento ou páginas em revisão.

---

## Stack

- **Framework / Runtime:** Next.js 16 (App Router), React 19, TypeScript (`strict`), Node.js 24
- **Estilo e Renderização:** Tailwind CSS 4, `@tailwindcss/typography`, `react-markdown`, `remark-gfm`, `lucide-react`
- **IA (Server-Side):** Google Gemini Flash via `@google/genai`
- **Qualidade e Testes:** Vitest, ESLint (`eslint-config-next`)

---

## Como rodar localmente

### Pré-requisitos

- **Node.js 24+** e `npm`
- Uma chave de API do **Google Gemini** (gerada no [Google AI Studio](https://aistudio.google.com/))

### Passo a passo

1. **Instale as dependências:**

   ```bash
   npm install
   ```

2. **Configure as variáveis de ambiente:**

   Crie `.env.local` a partir do modelo `.env.example`:

   ```bash
   # macOS / Linux
   cp .env.example .env.local
   ```

   ```powershell
   # Windows (PowerShell)
   Copy-Item .env.example .env.local
   ```

   Edite `.env.local` e preencha sua chave:

   ```dotenv
   GEMINI_API_KEY=sua_chave_aqui
   GEMINI_MODEL=gemini-2.5-flash
   ```

   > `GEMINI_MODEL` é opcional; quando omitido, o padrão utilizado é `gemini-2.5-flash`.

3. **Inicie o servidor de desenvolvimento:**

   ```bash
   npm run dev
   ```

4. Acesse [http://localhost:3000](http://localhost:3000).

### Scripts disponíveis

| Comando | Descrição |
| :--- | :--- |
| `npm run dev` | Inicia o servidor Next.js em modo desenvolvimento |
| `npm run build` | Gera o build de produção |
| `npm run start` | Executa o servidor de produção após o build |
| `npm test` | Executa a suíte de testes unitários com Vitest |
| `npm run typecheck` | Valida tipos com TypeScript (`tsc --noEmit`) |
| `npm run lint` | Executa o ESLint no projeto |

---

## Arquitetura Stateless e Privacidade

- **Sem banco de dados ou storage persistente:** o Note2PDF é stateless — nenhuma foto, transcrição ou edição é gravada em disco ou banco de dados pelo servidor.
- **Processamento em memória:** as imagens são comprimidas localmente no navegador e trafegam apenas em memória pelas rotas `/api/transcribe` e `/api/refine` durante a chamada à API do Google Gemini (sujeita às políticas de privacidade do provedor configurado).
- **Credenciais isoladas no backend:** `GEMINI_API_KEY` é lida exclusivamente no servidor via `.env.local` (ignorado pelo Git) e nunca é exposta ao código do cliente.
- **Sessão local no navegador:** o progresso existe apenas na aba ativa; ao fechar a guia ou iniciar uma nova sessão, os dados em memória são descartados.

---

## Licença

Distribuído sob a licença **MIT**. Consulte o arquivo [LICENSE](./LICENSE) para mais detalhes.
