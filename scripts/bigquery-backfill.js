/**
 * Carga inicial do espelho Firestore → BigQuery.
 *
 * As Cloud Functions bq* (functions/index.js) só enviam ao BigQuery o que é
 * gravado depois do deploy. Este script exporta os documentos que já existem
 * para arquivos NDJSON, no formato das tabelas <tabela>_raw_changelog
 * (docs/bigquery/setup.sql), com operation = IMPORT e timestamp = última
 * alteração do documento.
 *
 * Rodar (credencial em GOOGLE_APPLICATION_CREDENTIALS ou `gcloud auth
 * application-default login`):
 *
 *   node scripts/bigquery-backfill.js <pasta-de-saida> [tabela ...]
 *
 * (sem tabelas, exporta todas; com elas, só as citadas — ex.: `boitel
 * boitel_recebimentos parametros`) e carregar cada arquivo gerado:
 *
 *   bq load --location=US --source_format=NEWLINE_DELIMITED_JSON \
 *     confi.<tabela>_raw_changelog <pasta-de-saida>/<tabela>.ndjson
 *
 * Repetir a carga não altera o resultado das views *_raw_latest: vale sempre a
 * linha mais recente de cada documento.
 */
const fs = require("fs");
const path = require("path");
const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const PROJETO = "confi-5c988";

// Mesmos caminhos dos gatilhos em functions/index.js. O filtro por caminho
// descarta homônimos do collection group (coleção raiz legada `lotes`,
// `fazendas/{id}/movimentacoes` do iFarm).
const COLECOES = [
  { tabela: "fazendas", grupo: "fazendas", caminho: /^fazendas\/[^/]+$/ },
  { tabela: "lotes", grupo: "lotes", caminho: /^fazendas\/[^/]+\/lotes\/[^/]+$/ },
  {
    tabela: "lotes_movimentacoes",
    grupo: "movimentacoes",
    caminho: /^fazendas\/[^/]+\/lotes\/[^/]+\/movimentacoes\/[^/]+$/,
  },
  {
    tabela: "historico_mapa_trato",
    grupo: "historicoMapaTrato",
    caminho: /^fazendas\/[^/]+\/historicoMapaTrato\/[^/]+$/,
  },
  { tabela: "boitel", grupo: "boitel", caminho: /^fazendas\/[^/]+\/boitel\/[^/]+$/ },
  {
    tabela: "boitel_recebimentos",
    grupo: "recebimentos",
    caminho: /^fazendas\/[^/]+\/boitel\/[^/]+\/recebimentos\/[^/]+$/,
  },
  { tabela: "parametros", grupo: "parametros", caminho: /^fazendas\/[^/]+\/parametros\/[^/]+$/ },
  {
    tabela: "lotes_leituras",
    grupo: "leituras",
    caminho: /^fazendas\/[^/]+\/lotes\/[^/]+\/leituras\/[^/]+$/,
  },
  { tabela: "roteiros", grupo: "roteiros", caminho: /^fazendas\/[^/]+\/roteiros\/[^/]+$/ },
];

async function main() {
  const [saida, ...tabelas] = process.argv.slice(2);
  if (!saida) {
    console.error("Uso: node scripts/bigquery-backfill.js <pasta-de-saida> [tabela ...]");
    process.exit(1);
  }
  const desconhecidas = tabelas.filter((t) => !COLECOES.some((c) => c.tabela === t));
  if (desconhecidas.length) {
    console.error(`Tabela desconhecida: ${desconhecidas.join(", ")}`);
    process.exit(1);
  }
  fs.mkdirSync(saida, { recursive: true });

  initializeApp({ credential: applicationDefault(), projectId: PROJETO });
  const db = getFirestore();

  for (const { tabela, grupo, caminho } of COLECOES) {
    if (tabelas.length && !tabelas.includes(tabela)) continue;
    const snap = await db.collectionGroup(grupo).get();
    const linhas = snap.docs
      .filter((d) => caminho.test(d.ref.path))
      .map((d) =>
        JSON.stringify({
          timestamp: d.updateTime.toDate().toISOString(),
          event_id: null,
          document_path: d.ref.path,
          operation: "IMPORT",
          data: JSON.stringify(d.data()),
        })
      );
    const arquivo = path.join(saida, `${tabela}.ndjson`);
    fs.writeFileSync(arquivo, linhas.length ? linhas.join("\n") + "\n" : "");
    console.log(`${tabela}: ${linhas.length} documentos (de ${snap.size} no grupo) → ${arquivo}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
