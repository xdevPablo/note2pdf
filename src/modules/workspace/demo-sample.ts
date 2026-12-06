import { countIllegibleMarkers } from "@/modules/transcription/prompt";
import type { ReviewPageItem } from "./types";

export const DEMO_SAMPLE_DOCUMENT_TITLE =
  "Exemplo — Arquitetura, Filas e Checklist de Produção";

export const DEMO_SAMPLE_MODEL_LABEL = "exemplo offline (zero cota)";

const PAGE_1_ORIGINAL_MARKDOWN = `# Arquitetura — Filas & Resiliência

**Data:** 12/04

## 1. Por que desacoplar?
- Picos de tráfego não derrubam o checkout
- Workers escalam de forma independente
- Retry com [ilegível] exponencial evita efeito manada
- Isola falhas de APIs lentas (pagamento / OCR)

Fluxo: API → Fila (SQS / Redis) → Worker → DLQ (3x)
*Obs.: erro após 3 tentativas vai para DLQ*

## 2. Garantias de entrega
- At-least-once exige [ilegível] no consumidor
  - usar chave única (requestId) na tabela de eventos
- Timeout de visibilidade > tempo máx. do job
- Limitar concorrência por tenant para justiça
- Registrar correlationId em todos os logs

> **Regra prática de operação:** Monitorar sempre a idade da mensagem mais antiga na fila + taxa de crescimento da DLQ.`;

const PAGE_1_REFINED_MARKDOWN = `# Arquitetura — Filas e Resiliência

**Data:** 12/04

## 1. Por que desacoplar?

- Picos de tráfego não derrubam o checkout.
- Workers escalam de forma independente.
- Retry com **backoff** exponencial evita efeito manada.
- Isola falhas de APIs lentas (pagamento / OCR).

**Fluxo de processamento:** \`API → Fila (SQS / Redis) → Worker → DLQ (após 3 tentativas)\`

## 2. Garantias de entrega

- Entrega *at-least-once* exige **idempotência** no consumidor:
  - Usar chave única (\`requestId\`) na tabela de eventos.
- Configurar *visibility timeout* maior que o tempo máximo de execução do job.
- Limitar concorrência por tenant para manter justiça no consumo.
- Registrar \`correlationId\` em todos os logs.

> **Regra prática de operação:** monitorar continuamente a idade da mensagem mais antiga na fila e a taxa de crescimento da DLQ.`;

const PAGE_2_ORIGINAL_MARKDOWN = `# Checklist de Produção & Métricas

## 3. Tabela de alertas (SLO)

| Indicador | Meta | Ação imediata |
| --- | --- | --- |
| Latência p95 | < 350 ms | Revisar índices SQL |
| Erro HTTP 5xx | < 0,5% | Rollback automático |
| Fila parada (DLQ) | 0 msgs | Acionar [ilegível] |

## 4. Próximos passos da sprint
- [x] Limite diário por IP na borda (janela 24h)
- [x] Compressão das imagens no navegador antes do envio
- [ ] Configurar [ilegível] no cliente externo
- [ ] Validar plano B em caso de erro HTTP 429

Obs. para o deploy:
- Retornar cabeçalho Retry-After quando cota diária acabar
- Nunca gravar chaves pessoais ou IP em texto claro nos logs`;

const PAGE_2_REFINED_MARKDOWN = `# Checklist de Produção e Métricas

## 3. Tabela de alertas (SLO)

| Indicador | Meta | Ação imediata |
| --- | --- | --- |
| Latência p95 | < 350 ms | Revisar índices SQL |
| Erro HTTP 5xx | < 0,5% | Rollback automático |
| Fila parada (DLQ) | 0 mensagens | Acionar **on-call** |

## 4. Próximos passos da sprint

- [x] Limite diário por IP na borda (janela de 24h)
- [x] Compressão das imagens no navegador antes do envio
- [ ] Configurar **circuit breaker** no cliente externo
- [ ] Validar plano B em caso de erro HTTP \`429\`

### Observações para o deploy

- Retornar cabeçalho \`Retry-After\` quando a cota diária for atingida.
- Nunca gravar chaves pessoais ou endereços IP em texto claro nos logs.`;

function createEmptyDemoFile(name: string): File {
  if (typeof File === "function") {
    return new File([], name, { type: "image/svg+xml" });
  }
  return { name, size: 0, type: "image/svg+xml" } as unknown as File;
}

export function createDemoSamplePages(): ReviewPageItem[] {
  return [
    {
      id: "demo-sample-page-1",
      pageNumber: 1,
      fileName: "exemplo-pagina-01.svg",
      previewUrl: "/demo/pagina-01.svg",
      sourceFile: createEmptyDemoFile("exemplo-pagina-01.svg"),
      originalMarkdown: PAGE_1_ORIGINAL_MARKDOWN,
      refined: {
        markdown: PAGE_1_REFINED_MARKDOWN,
        aiSnapshotMarkdown: PAGE_1_REFINED_MARKDOWN,
        inferences: [
          {
            inferredText: "backoff",
            context: "Retry com [ilegível] exponencial evita efeito manada",
            reason:
              "Traço borrado e termo padrão de arquitetura distribuída associado a 'retry ... exponencial'.",
            confidence: "high",
          },
          {
            inferredText: "idempotência",
            context: "At-least-once exige [ilegível] no consumidor",
            reason:
              "Confirmado pela anotação logo abaixo ('usar chave única requestId') e pelos caracteres iniciais/finais.",
            confidence: "high",
          },
        ],
        structureChanges: [
          "Padronizou espaçamento entre títulos e listas.",
          "Destacou termos técnicos inline (requestId, correlationId e fluxo da DLQ).",
        ],
        summary:
          "2 trechos [ilegível] estimados com alta confiança e hierarquia Markdown ajustada.",
        model: DEMO_SAMPLE_MODEL_LABEL,
        wasManuallyEdited: false,
        isOutdatedRelativeToOriginal: false,
      },
      activeVersion: "original",
      refinementStatus: "ready",
      refinementError: null,
      markdown: PAGE_1_ORIGINAL_MARKDOWN,
      illegibleCount: countIllegibleMarkers(PAGE_1_ORIGINAL_MARKDOWN),
      isDemoSample: true,
    },
    {
      id: "demo-sample-page-2",
      pageNumber: 2,
      fileName: "exemplo-pagina-02.svg",
      previewUrl: "/demo/pagina-02.svg",
      sourceFile: createEmptyDemoFile("exemplo-pagina-02.svg"),
      originalMarkdown: PAGE_2_ORIGINAL_MARKDOWN,
      refined: {
        markdown: PAGE_2_REFINED_MARKDOWN,
        aiSnapshotMarkdown: PAGE_2_REFINED_MARKDOWN,
        inferences: [
          {
            inferredText: "on-call",
            context: "Fila parada (DLQ) | 0 msgs | Acionar [ilegível]",
            reason:
              "Hífen visível no borrado e ação operacional padrão para alertas críticos de SLO.",
            confidence: "high",
          },
          {
            inferredText: "circuit breaker",
            context: "Configurar [ilegível] no cliente externo",
            reason:
              "Extensão do traço manuscrito coerente com padrão de resiliência para chamadas externas.",
            confidence: "medium",
          },
        ],
        structureChanges: [
          "Transformou 'Obs. para o deploy' em subtítulo H3 estruturado.",
          "Formatou cabeçalho Retry-After e código HTTP 429 como código inline.",
        ],
        summary:
          "2 trechos [ilegível] estimados na tabela de SLO e checklist, com subtítulo de deploy organizado.",
        model: DEMO_SAMPLE_MODEL_LABEL,
        wasManuallyEdited: false,
        isOutdatedRelativeToOriginal: false,
      },
      activeVersion: "original",
      refinementStatus: "ready",
      refinementError: null,
      markdown: PAGE_2_ORIGINAL_MARKDOWN,
      illegibleCount: countIllegibleMarkers(PAGE_2_ORIGINAL_MARKDOWN),
      isDemoSample: true,
    },
  ];
}
