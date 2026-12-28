-- Lotes (iConfi) no BigQuery — fonte para o Power BI.
--
-- Uma linha por lote, com as colunas da antiga aba "Lotes" da planilha do
-- dashboard (produtor, status, recebimento e os custos de cobrança do boitel)
-- e os indicadores do lote que o app mostra na Análise de Lote e no dashboard.
-- A coluna `lote` ("Lote N") é a mesma da view `relatorio_historico`, para
-- relacionar as duas no Power BI.
--
-- Mesmas regras do app:
--   modalidade            lote sem o campo é gado próprio (modalidadeDoLote)
--   custo_operacional     o do lote; sem ele, o parâmetro `custo_operacional`
--                         da fazenda (custoOperacionalDoLote)
--   custos do boitel e    só valem para lote de modalidade Boitel; zero nos
--   recebimento           demais (services/boitel.ts)
--   custo_boitel_acordado parcela do custo boitel, informativa: não entra na
--                         cobrança (utils/cobrancaBoitel.ts)
--   quantidade            entradas − saídas (calcQtdAtual)
--   data_entrada          data da primeira entrada
--   dias_confinamento     hoje − data_entrada (docs/02-calculos.md §1.4); no
--                         lote encerrado (inativo ou sem animais), conta até a
--                         última movimentação
--   peso_entrada          média das entradas ponderada pela quantidade (§1.3)
--   peso_projetado_hoje   cada movimentação projetada até hoje pelo GMD
--                         estimado do lote (calcPesoMedio, §1.2); vazio no lote
--                         encerrado
--   peso_consumo_hoje     peso_entrada + Σ gmdReal do histórico de trato (§1.7)
--   peso_previsto_abate   meta de peso de abate do cadastro do lote
--   gmd_real_medio        Σ gmdReal ÷ dias_confinamento (§1.6)
--   data_prevista_abate   hoje + (peso_previsto_abate − peso_consumo_hoje) ÷
--                         gmd_real_medio, arredondado para cima; hoje se o lote
--                         já chegou no peso. Só para lote em andamento, com
--                         meta de abate e com GMD real
--   diaria_media,         comida por cabeça + custo operacional (R$/cab/dia),
--   diaria_media_5_dias,  ponderada por animais-dia, como na Análise de Lote
--   diaria_hoje           (§8): todos os dias, os 5 últimos e o último dia com
--                         custo — este é o de `diaria_hoje_data`. O custo boitel
--                         não entra (está em `custo_boitel`)
--   leitura_cocho_hoje    nota da leitura de cocho de hoje (a mais recente do
--                         dia, §1.8); vazia enquanto o lote não foi lido hoje.
--                         `leitura_cocho_ultima` e `leitura_cocho_ultima_data`
--                         trazem a última leitura, de qualquer dia
--   dieta_atual           dieta do roteiro que atende o piquete do lote; lote
--                         sem piquete em roteiro (inativo) fica com a dieta do
--                         último trato do histórico
--   mortes                cabeças das saídas do tipo Morte
--
-- "Hoje" é a data em Mato Grosso do Sul (America/Campo_Grande) no momento em
-- que a view é consultada — no Power BI, o momento da atualização dos dados.
--
-- Retorna só a fazenda zumNVjjrlKxidHRPHjVv (constante em `ref`); para outra
-- fazenda, troque o id ali — o espelho no BigQuery tem todas.
--
-- Lê as views *_raw_latest criadas por docs/bigquery/setup.sql.
--
-- Rodar (é seguro repetir) antes de docs/bigquery/relatorio-historico.sql, que
-- lê esta view:
--   bq query --use_legacy_sql=false --location=US < docs/bigquery/lotes.sql

CREATE OR REPLACE VIEW `confi-5c988.confi.lotes` AS
WITH
ref AS (
  SELECT
    'fazendas/zumNVjjrlKxidHRPHjVv/' AS prefixo,
    CURRENT_DATE('America/Campo_Grande') AS hoje
),

fazendas AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)$') AS fazenda_id,
    JSON_VALUE(data, '$.nome') AS fazenda_nome
  FROM `confi-5c988.confi.fazendas_raw_latest`
),

lotes AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/lotes/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/lotes/([^/]+)$') AS lote_id,
    IFNULL(CAST(SAFE_CAST(JSON_VALUE(data, '$.numero') AS FLOAT64) AS INT64), 0) AS lote_numero,
    IFNULL(JSON_VALUE(data, '$.produtor'), '') AS produtor,
    IFNULL(SAFE_CAST(JSON_VALUE(data, '$.ativo') AS BOOL), TRUE) AS ativo,
    IFNULL(JSON_VALUE(data, '$.modalidade') = 'boitel', FALSE) AS boitel,
    SAFE_CAST(JSON_VALUE(data, '$.custoOperacional') AS FLOAT64) AS custo_operacional,
    NULLIF(JSON_VALUE(data, '$.piqueteId'), '') AS piquete_id,
    NULLIF(JSON_VALUE(data, '$.piqueteNome'), '') AS piquete,
    NULLIF(JSON_VALUE(data, '$.categoria'), '') AS categoria,
    IFNULL(SAFE_CAST(JSON_VALUE(data, '$.gmdEstimado') AS FLOAT64), 0) AS gmd_estimado,
    SAFE_CAST(JSON_VALUE(data, '$.pesoAbate') AS FLOAT64) AS peso_abate
  FROM `confi-5c988.confi.lotes_raw_latest`, ref
  WHERE STARTS_WITH(document_path, ref.prefixo)
),

-- parâmetro `custo_operacional` da fazenda (R$/cab/dia)
custo_operacional_padrao AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/parametros/[^/]+$') AS fazenda_id,
    MAX(SAFE_CAST(JSON_VALUE(data, '$.valor') AS FLOAT64)) AS valor
  FROM `confi-5c988.confi.parametros_raw_latest`
  WHERE JSON_VALUE(data, '$.descricao') = 'custo_operacional'
  GROUP BY fazenda_id
),

boitel AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/boitel/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/boitel/([^/]+)$') AS lote_id,
    SAFE_CAST(JSON_VALUE(data, '$.custoBoitel') AS FLOAT64) AS custo_boitel,
    SAFE_CAST(JSON_VALUE(data, '$.custoAdicionalDia') AS FLOAT64) AS custo_adicional_dia,
    SAFE_CAST(JSON_VALUE(data, '$.custoBoitelAcordado') AS FLOAT64) AS custo_boitel_acordado
  FROM `confi-5c988.confi.boitel_raw_latest`
),

recebimentos AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/boitel/[^/]+/recebimentos/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/boitel/([^/]+)/recebimentos/[^/]+$') AS lote_id,
    SUM(IFNULL(SAFE_CAST(JSON_VALUE(data, '$.valor') AS FLOAT64), 0)) AS recebimento
  FROM `confi-5c988.confi.boitel_recebimentos_raw_latest`
  GROUP BY fazenda_id, lote_id
),

movimentacoes AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/lotes/[^/]+/movimentacoes/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/lotes/([^/]+)/movimentacoes/[^/]+$') AS lote_id,
    JSON_VALUE(data, '$.evento') AS evento,
    IFNULL(JSON_VALUE(data, '$.movimentacao'), '') AS movimentacao, -- Compra, Venda, Morte…
    JSON_VALUE(data, '$.data') AS data, -- yyyy-mm-dd
    IFNULL(SAFE_CAST(JSON_VALUE(data, '$.quantidade') AS FLOAT64), 0) AS quantidade,
    IFNULL(SAFE_CAST(JSON_VALUE(data, '$.pesoMedio') AS FLOAT64), 0) AS peso_medio
  FROM `confi-5c988.confi.lotes_movimentacoes_raw_latest`, ref
  WHERE STARTS_WITH(document_path, ref.prefixo)
),

-- quantidade, entrada, mortes e peso projetado, direto das movimentações
rebanho AS (
  SELECT
    m.fazenda_id,
    m.lote_id,
    SUM(IF(m.evento = 'Entrada', m.quantidade, -m.quantidade)) AS quantidade,
    SAFE.PARSE_DATE('%Y-%m-%d', MIN(IF(m.evento = 'Entrada', m.data, NULL))) AS data_entrada,
    SAFE.PARSE_DATE('%Y-%m-%d', MAX(m.data)) AS ultima_movimentacao,
    -- calcularPesoMedioInicial
    SAFE_DIVIDE(
      SUM(IF(m.evento = 'Entrada', m.quantidade * m.peso_medio, 0)),
      SUM(IF(m.evento = 'Entrada', m.quantidade, 0))
    ) AS peso_entrada,
    SUM(IF(
      m.evento = 'Saida' AND REGEXP_CONTAINS(UPPER(m.movimentacao), 'MORTE'),
      m.quantidade,
      0
    )) AS mortes,
    -- calcPesoMedio: entradas somam, saídas descontam, cada uma com o peso
    -- levado até hoje pelo GMD estimado do lote
    SUM(
      IF(m.evento = 'Entrada', 1, -1) * m.quantidade * (
        m.peso_medio + l.gmd_estimado * GREATEST(
          0,
          DATE_DIFF(ref.hoje, SAFE.PARSE_DATE('%Y-%m-%d', m.data), DAY)
        )
      )
    ) AS peso_total_projetado
  FROM movimentacoes AS m
  JOIN lotes AS l
    ON l.fazenda_id = m.fazenda_id AND l.lote_id = m.lote_id
  CROSS JOIN ref
  GROUP BY m.fazenda_id, m.lote_id
),

historico AS (
  SELECT
    document_path,
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/historicoMapaTrato/[^/]+$') AS fazenda_id,
    JSON_VALUE(data, '$.data') AS data, -- yyyy-mm-dd
    JSON_VALUE(data, '$.dietaNome') AS dieta_nome,
    JSON_QUERY_ARRAY(data, '$.msPorLote') AS ms_por_lote,
    JSON_QUERY_ARRAY(data, '$.custoPorLote') AS custo_por_lote
  FROM `confi-5c988.confi.historico_mapa_trato_raw_latest`, ref
  WHERE STARTS_WITH(document_path, ref.prefixo)
    AND IFNULL(JSON_VALUE(data, '$.data'), '') != ''
),

-- msPorLote[] aberto em linhas; se o lote repetir no documento, vale o primeiro
ms AS (
  SELECT
    h.document_path,
    JSON_VALUE(e, '$.loteId') AS lote_id,
    JSON_VALUE(e, '$.dieta') AS dieta, -- só no histórico migrado da planilha
    SAFE_CAST(JSON_VALUE(e, '$.gmdReal') AS FLOAT64) AS gmd_real
  FROM historico AS h, UNNEST(h.ms_por_lote) AS e WITH OFFSET AS pos
  WHERE IFNULL(JSON_VALUE(e, '$.loteId'), '') != ''
  QUALIFY ROW_NUMBER() OVER (
    PARTITION BY h.document_path, JSON_VALUE(e, '$.loteId') ORDER BY pos
  ) = 1
),

custo AS (
  SELECT
    h.document_path,
    JSON_VALUE(e, '$.loteId') AS lote_id,
    SAFE_CAST(JSON_VALUE(e, '$.custo') AS FLOAT64) AS custo
  FROM historico AS h, UNNEST(h.custo_por_lote) AS e WITH OFFSET AS pos
  WHERE IFNULL(JSON_VALUE(e, '$.loteId'), '') != ''
  QUALIFY ROW_NUMBER() OVER (
    PARTITION BY h.document_path, JSON_VALUE(e, '$.loteId') ORDER BY pos
  ) = 1
),

-- um registro por documento × lote presente em msPorLote ou custoPorLote
-- (o `dailyData` da Análise de Lote)
tratos AS (
  SELECT
    h.fazenda_id,
    document_path,
    lote_id,
    h.data,
    COALESCE(NULLIF(ms.dieta, ''), NULLIF(h.dieta_nome, '')) AS dieta,
    IFNULL(ms.gmd_real, 0) AS gmd_real,
    IFNULL(custo.custo, 0) AS custo
  FROM ms
  FULL JOIN custo USING (document_path, lote_id)
  JOIN historico AS h USING (document_path)
),

-- cabeças no dia do trato: entradas − saídas com data ≤ dia (calcQtdNaData)
cabecas AS (
  SELECT
    t.document_path,
    t.lote_id,
    SUM(IF(m.evento = 'Entrada', m.quantidade, -m.quantidade)) AS cabecas
  FROM tratos AS t
  JOIN movimentacoes AS m
    ON m.fazenda_id = t.fazenda_id AND m.lote_id = t.lote_id
  WHERE m.data IS NULL OR m.data <= t.data
  GROUP BY t.document_path, t.lote_id
),

consumo AS (
  SELECT
    fazenda_id,
    lote_id,
    SUM(IF(gmd_real > 0, gmd_real, 0)) AS soma_gmd,
    ARRAY_AGG(dieta IGNORE NULLS ORDER BY data DESC, document_path DESC LIMIT 1)[SAFE_OFFSET(0)] AS ultima_dieta
  FROM tratos
  GROUP BY fazenda_id, lote_id
),

-- comida por cabeça, ponderada por animais-dia, nos dias com custo e animais
diarias AS (
  SELECT
    fazenda_id,
    lote_id,
    SAFE_DIVIDE(SUM(custo), SUM(cabecas)) AS comida_media,
    SAFE_DIVIDE(SUM(IF(recente <= 5, custo, 0)), SUM(IF(recente <= 5, cabecas, 0))) AS comida_5_dias,
    SAFE_DIVIDE(SUM(IF(recente = 1, custo, 0)), SUM(IF(recente = 1, cabecas, 0))) AS comida_hoje,
    SAFE.PARSE_DATE('%Y-%m-%d', MAX(data)) AS data_hoje
  FROM (
    SELECT
      t.fazenda_id,
      t.lote_id,
      t.data,
      t.custo,
      c.cabecas,
      ROW_NUMBER() OVER (
        PARTITION BY t.fazenda_id, t.lote_id ORDER BY t.data DESC, t.document_path DESC
      ) AS recente
    FROM tratos AS t
    JOIN cabecas AS c USING (document_path, lote_id)
    WHERE t.custo > 0 AND c.cabecas > 0
  )
  GROUP BY fazenda_id, lote_id
),

-- última leitura de cocho do lote: maior data e, no mesmo dia, maior criadoEm
-- (escolherLeituraMaisRecente)
leituras AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/lotes/[^/]+/leituras/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/lotes/([^/]+)/leituras/[^/]+$') AS lote_id,
    JSON_VALUE(e.data, '$.nota') AS nota,
    SAFE.PARSE_DATE('%Y-%m-%d', JSON_VALUE(e.data, '$.data')) AS data
  FROM `confi-5c988.confi.lotes_leituras_raw_latest` AS e, ref
  WHERE STARTS_WITH(document_path, ref.prefixo)
  QUALIFY ROW_NUMBER() OVER (
    PARTITION BY fazenda_id, lote_id
    ORDER BY
      IFNULL(JSON_VALUE(e.data, '$.data'), '') DESC,
      IFNULL(SAFE_CAST(JSON_VALUE(e.data, '$.criadoEm') AS FLOAT64), 0) DESC,
      e.timestamp DESC -- leituras antigas, sem criadoEm: a gravada por último
  ) = 1
),

-- dieta do roteiro que atende cada piquete (roteiro ativo tem preferência)
dieta_do_piquete AS (
  SELECT
    REGEXP_EXTRACT(r.document_path, r'^fazendas/([^/]+)/roteiros/[^/]+$') AS fazenda_id,
    JSON_VALUE(p, '$.piqueteId') AS piquete_id,
    JSON_VALUE(r.data, '$.dietaNome') AS dieta
  FROM `confi-5c988.confi.roteiros_raw_latest` AS r, UNNEST(JSON_QUERY_ARRAY(r.data, '$.piquetes')) AS p
  WHERE IFNULL(JSON_VALUE(p, '$.piqueteId'), '') != ''
    AND IFNULL(JSON_VALUE(r.data, '$.dietaNome'), '') != ''
  QUALIFY ROW_NUMBER() OVER (
    PARTITION BY fazenda_id, piquete_id
    ORDER BY
      IFNULL(SAFE_CAST(JSON_VALUE(r.data, '$.ativo') AS BOOL), TRUE) DESC,
      r.document_path DESC
  ) = 1
),

-- indicadores que dependem uns dos outros, já por lote
indicadores AS (
  SELECT
    l.fazenda_id,
    l.lote_id,
    IFNULL(rb.quantidade, 0) AS quantidade,
    rb.data_entrada,
    rb.peso_entrada,
    IFNULL(rb.mortes, 0) AS mortes,
    IFNULL(l.ativo AND rb.quantidade > 0, FALSE) AS em_andamento,
    IF(l.ativo AND rb.quantidade > 0, rb.peso_total_projetado / rb.quantidade, NULL) AS peso_projetado_hoje,
    rb.peso_entrada + co.soma_gmd AS peso_consumo_hoje,
    co.soma_gmd,
    co.ultima_dieta,
    GREATEST(
      0,
      DATE_DIFF(
        IF(l.ativo AND rb.quantidade > 0, ref.hoje, rb.ultima_movimentacao),
        rb.data_entrada,
        DAY
      )
    ) AS dias_confinamento
  FROM lotes AS l
  CROSS JOIN ref
  LEFT JOIN rebanho AS rb
    ON rb.fazenda_id = l.fazenda_id AND rb.lote_id = l.lote_id
  LEFT JOIN consumo AS co
    ON co.fazenda_id = l.fazenda_id AND co.lote_id = l.lote_id
)

SELECT
  l.fazenda_id,
  f.fazenda_nome,
  l.lote_id,
  l.lote_numero,
  CONCAT('Lote ', CAST(l.lote_numero AS STRING)) AS lote,
  l.produtor,
  IF(l.ativo, 'Ativo', 'Inativo') AS status,
  IF(l.boitel, 'Boitel', 'Gado Próprio') AS modalidade,
  IF(l.boitel, IFNULL(r.recebimento, 0), 0) AS recebimento, -- total recebido (R$)
  cop.custo_operacional, -- R$/cab/dia
  IF(l.boitel AND b.custo_boitel > 0, b.custo_boitel, 0) AS custo_boitel, -- R$/cab/dia
  IF(l.boitel AND b.custo_adicional_dia > 0, b.custo_adicional_dia, 0) AS custo_adicional_dia, -- R$/dia do lote
  IF(l.boitel AND b.custo_boitel_acordado > 0, b.custo_boitel_acordado, 0) AS custo_boitel_acordado, -- R$/cab/dia
  l.piquete,
  l.categoria,
  i.quantidade, -- animais no lote hoje
  i.data_entrada,
  i.dias_confinamento,
  i.peso_entrada, -- kg/cab
  i.peso_projetado_hoje, -- kg/cab, pelo GMD estimado
  i.peso_consumo_hoje, -- kg/cab, pelo GMD real (consumo)
  IF(l.peso_abate > 0, l.peso_abate, NULL) AS peso_previsto_abate, -- kg/cab
  SAFE_DIVIDE(i.soma_gmd, i.dias_confinamento) AS gmd_real_medio, -- kg/cab/dia
  IF(
    i.em_andamento AND l.peso_abate > 0 AND i.soma_gmd > 0 AND i.dias_confinamento > 0,
    DATE_ADD(
      ref.hoje,
      INTERVAL CAST(CEIL(
        GREATEST(0, l.peso_abate - i.peso_consumo_hoje) / (i.soma_gmd / i.dias_confinamento)
      ) AS INT64) DAY
    ),
    NULL
  ) AS data_prevista_abate,
  d.comida_media + cop.custo_operacional AS diaria_media, -- R$/cab/dia
  d.comida_5_dias + cop.custo_operacional AS diaria_media_5_dias, -- R$/cab/dia
  d.comida_hoje + cop.custo_operacional AS diaria_hoje, -- R$/cab/dia, do dia `diaria_hoje_data`
  d.data_hoje AS diaria_hoje_data,
  IF(lc.data = ref.hoje, lc.nota, NULL) AS leitura_cocho_hoje,
  lc.nota AS leitura_cocho_ultima,
  lc.data AS leitura_cocho_ultima_data,
  COALESCE(dp.dieta, i.ultima_dieta) AS dieta_atual,
  i.mortes
FROM lotes AS l
CROSS JOIN ref
JOIN indicadores AS i
  ON i.fazenda_id = l.fazenda_id AND i.lote_id = l.lote_id
LEFT JOIN fazendas AS f
  ON f.fazenda_id = l.fazenda_id
LEFT JOIN custo_operacional_padrao AS p
  ON p.fazenda_id = l.fazenda_id
CROSS JOIN UNNEST([STRUCT(
  CASE
    WHEN l.custo_operacional >= 0 THEN l.custo_operacional
    WHEN p.valor > 0 THEN p.valor
    ELSE 0
  END AS custo_operacional
)]) AS cop
LEFT JOIN boitel AS b
  ON b.fazenda_id = l.fazenda_id AND b.lote_id = l.lote_id
LEFT JOIN recebimentos AS r
  ON r.fazenda_id = l.fazenda_id AND r.lote_id = l.lote_id
LEFT JOIN diarias AS d
  ON d.fazenda_id = l.fazenda_id AND d.lote_id = l.lote_id
LEFT JOIN leituras AS lc
  ON lc.fazenda_id = l.fazenda_id AND lc.lote_id = l.lote_id
LEFT JOIN dieta_do_piquete AS dp
  ON dp.fazenda_id = l.fazenda_id AND dp.piquete_id = l.piquete_id;
