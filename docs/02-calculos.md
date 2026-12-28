# 02 — Cálculos do Sistema

[← Voltar ao índice](./README.md)

Todas as fórmulas abaixo foram extraídas do código. Convenções: pesos em **kg** (exceto conferência de MS, em gramas), percentuais de **0 a 100**, datas civis no formato `yyyy-mm-dd`, dias = `floor((hoje − data) / 86 400 000 ms)`.

Os módulos puros (sem React Native) estão em `src/utils/loteCalcCore.ts`, `gmdCalc.ts`, `materiaSecaCalc.ts`, `insumoAutonomia.ts`, `piqueteOrdenacao.ts`, `resultadoLote.ts`, `estoqueLavoura.ts` e em `src/services/sisbov.ts`, `faixasProcesso.ts`, `eventoUtils.ts`, `protocoloUtils.ts`, `embarque.ts`, `gtaParser.ts` — por isso podem ser verificados pelos scripts `npm run verificar:*`.

---

## 1. Lote: quantidade, peso e dias

### 1.1 Quantidade atual e quantidade em uma data
`utils/mapaTratoCalc.ts::calcQtdAtual` · `utils/loteCalcCore.ts::calcQtdAtual` / `calcQtdNaData` · `components/LoteCard.tsx::calcularQuantidadeAtual`

```
qtdAtual        = Σ quantidade (evento = "Entrada") − Σ quantidade (evento = "Saida")
qtdNaData(d)    = idem, só movimentações com data ≤ d   (saída no dia já desconta)
```
Toda média por cabeça ao longo do tempo (análise de lote, relatório histórico, consumo de ontem no dashboard) usa `qtdNaData`, nunca `qtdAtual`.

### 1.2 Peso médio projetado (hoje)
`calcPesoMedio(movs, gmdEstimado)` (mesmos três arquivos)

Cada movimentação é projetada individualmente com o GMD estimado do lote desde a sua data:

```
para cada movimentação m:
    dias          = max(0, floor((hoje − m.data) / 1 dia))
    pesoAjustado  = m.pesoMedio + gmdEstimado × dias
    Entrada: pesoTotal += m.quantidade × pesoAjustado
    Saída:   pesoTotal −= m.quantidade × pesoAjustado

pesoMedio = pesoTotal / qtdAtual        (0 se qtdAtual ≤ 0)
```

### 1.3 Peso médio de entrada
`LoteCard.tsx::calcularPesoMedioInicial`

```
pesoEntrada = Σ(quantidade × pesoMedio) das Entradas / Σ quantidade das Entradas
```

### 1.4 Dias de trato / confinamento
`home.tsx`, `analise-lote.tsx`

```
diasTrato = max(0, floor((hoje − dataPrimeiraEntrada) / 1 dia))
```

### 1.5 Peso projetado hoje (dashboard)
```
pesoHojeProjetado = pesoEntrada + gmdEstimado × diasTrato
```

### 1.6 GMD real médio e peso real (dashboard `home.tsx`)
A partir de `historicoMapaTrato[].msPorLote[].gmdReal` (só valores > 0 são somados):

```
somaGmd       = Σ gmdReal (todos os dias com descarga, gmdReal > 0)
gmdRealMedio  = somaGmd / diasTrato            (0 se diasTrato = 0)
pesoReal      = pesoEntrada + somaGmd          (0 se somaGmd = 0)
```

> Observação: a média divide pelos dias de confinamento, não pelo número de dias com registro — dias sem descarga puxam a média para baixo por construção.

### 1.7 Peso por consumo e evolução de peso
- `analise-lote.tsx`: `pesoConsumo = pesoEntrada + Σ gmdReal` dos dias com dados.
- `services/relatorioHistoricoLotes.ts`: `evolucaoPeso` acumula `gmdReal > 0` dia a dia a partir de `pesoEntrada`; `quantidade` na data = entradas − saídas com `data ≤ dia`.

### 1.8 Leitura mais recente do dia
`loteCalcCore.ts::escolherLeituraMaisRecente` — entre várias leituras, vence a de maior `data`; em empate, maior `criadoEm` (docs antigos sem `criadoEm` contam como 0).

### 1.9 Ordenação de piquetes
`utils/piqueteOrdenacao.ts::compararPiquetes` — extrai prefixo alfabético e número do nome (`/^([A-Za-zÀ-ÿ]+)\s*(\d+)/`). Ordem de prefixos: `piquete` (0) < `rinc` (1) < `rn` (2) < demais (99, alfabético); depois pelo número.

---

## 2. Modelo energético — GMD a partir do consumo

`utils/gmdCalc.ts::calcGmdNRC(cmsAnimalKgMS, pesoVivo, ndt, fatores)` · etapas intermediárias em `calcGmdDetalhado` · reexportado por `utils/mapaTratoCalc.ts` · verificado por `scripts/verificar-gmd.ts` (`npm run verificar:gmd`)

O GMD real do dia **não** vem da diferença entre peso de entrada e peso de saída. Ele é estimado pelo mesmo modelo energético empírico da planilha *Controle Confinamento Pecuária RF* (energia da dieta na aba `Plan2`, linhas 36–41; GMD na aba `Resumo`): calcula-se quanta energia sobra depois da mantença e essa energia é convertida em ganho de peso.

```
GMD = 13,91 × Eganho^0,9116 / ( 0,95 × (PV × 0,95 × GEC)^0,6837 )
```

Entradas: consumo de MS por animal (kg/dia), peso vivo (kg), NDT da dieta (% de 0 a 100) e os fatores `{fatorRaca, fatorGec, fatorImplante, fatorCompensatorio, fatorAditivo, perdas}`. Retorna 0 se `cms ≤ 0`, `pesoVivo ≤ 0` ou `ndt ≤ 0`.

**Etapa 1 — Energia da dieta (Mcal/kg MS)**
```
EM  = (NDT / 100) × 4,4 × 0,82
NEm = (1,37·EM − 0,138·EM² + 0,0105·EM³ − 1,12) / (2 − fatorAditivo)
NEg =  1,42·EM − 0,174·EM² + 0,0122·EM³ − 1,65
→ se NEm ≤ 0, NEg ≤ 0 ou fatorAditivo ≥ 2: GMD = 0
```
O ionóforo da dieta entra só aqui, aumentando a NEm (monensina 1,12 → divide por 0,88). Ele não multiplica mais o GMD final.

**Etapa 2 — Consumo efetivo**
```
CMSefetivo = CMS × (1 − perdas)
```
`perdas` vem do parâmetro `perdas_cocho` (em %, tabela *Parâmetros*). Sem o parâmetro, ou com valor fora de 0–100, usa 2 % (`PERDAS_COCHO_PADRAO`), que é o valor da planilha.

**Etapa 3 — Energia destinada à mantença (Mcal/dia)**
```
ELm = 0,077 × (PV × 0,95)^0,75 × fatorRaca × fatorCompensatorio
```

**Etapa 4 — Consumo disponível para ganho (kg MS/dia)**
```
CMSmantença = ELm / NEm
CMSganho    = CMSefetivo − CMSmantença
→ se CMSganho ≤ 0: GMD = 0        (o consumo não cobre a mantença)
```

**Etapa 5 — Energia disponível para ganho (Mcal/dia)**
```
Eganho = CMSganho × NEg × fatorImplante
```

**Etapa 6 — Conversão da energia em GMD (kg/dia)**
```
GMD = 13,91 × Eganho^0,9116 / ( 0,95 × (PV × 0,95 × fatorGec)^0,6837 )
```
`PV × 0,95` é o peso em jejum; multiplicado pelo GEC vira o peso equivalente. A divisão final por 0,95 converte o ganho em jejum de volta para ganho de peso vivo.

**Exemplo** — CMS 10 kg, PV 500 kg, NDT 77,5 %, Nelore (0,89), macho inteiro TC 5 (GEC 0,83), sem implante (0,95), sem compensatório (1), monensina (1,12), perdas 2 %:

| Etapa | Valor |
| --- | --- |
| EM | 2,7962 |
| NEm | 2,1152 |
| NEg | 1,2269 |
| CMS efetivo | 9,80 kg |
| ELm | 6,973 Mcal |
| CMS mantença | 3,296 kg |
| CMS ganho | 6,504 kg |
| Eganho | 7,580 Mcal |
| **GMD** | **1,559 kg/dia** |

**Conferência com a planilha** — `scripts/verificar-gmd.ts` reproduz quatro dias do Lote 1 da planilha (CMS, PV e GMD das linhas 1225, 1869 e 1666 da aba `Resumo`) com diferença menor que 10⁻⁹:

| Dieta (NDT) | CMS (kg) | PV (kg) | GMD planilha = app |
| --- | --- | --- | --- |
| R1-26 Adap (75 %) | 8,83 | 615,7 | 0,944 |
| R1-26 Adap (75 %) | 12,91 | 620,4 | 1,650 |
| R14-25 Term (80,8 %) | 16,59 | 701,7 | 2,339 |
| R4-26 Term (79 %) | 15,23 | 723,6 | 1,958 |

**Diferenças para a planilha**
- Na planilha, quando o consumo fica entre `ELm` e `ELm / NEm`, a célula dá erro (`#NÚM!`); o app devolve 0.
- A planilha projeta o PV do dia somando o GMD calculado nos dias anteriores; o app usa o peso médio projetado com o `gmdEstimado` do lote (§1.2).

**Histórico** — até 13/11/2026 o app usava outra forma do modelo NRC (`DE = NDT × 0,04409`, peso em jejum `PV × 0,96`, mantença sobre o peso equivalente e sem fatores, `GMD = (RE / (0,0557 × EQSBW^0,75))^(1/1,097) × raça × implante × compensatório × aditivo`, sem perdas). Nos quatro casos acima ela dava de 7 a 11 % menos que a planilha. Em 18/11/2026 os `gmdReal` gravados em `historicoMapaTrato` foram recalculados com o modelo atual e os fatores vigentes de cada fazenda (Buriti: 564 lote-dias; Rincão: 890). Ficaram de fora os documentos `migrado_{data}` da Rincão, cujo GMD já veio pronto da planilha. Como o documento do app não guarda as cabeças do dia, elas foram reconstruídas (`totalMS ÷ cmsRealizado` = cabeças × peso médio) e conferidas reproduzindo o valor gravado com a fórmula e os fatores da época. Aparelhos com versão anterior do app continuam gravando com a fórmula antiga até serem atualizados.

**Origem dos fatores** (tabelas auxiliares, `fetchMapaTratoData`):

| Fator | Tabela | Chave | Padrão | Onde entra |
| --- | --- | --- | --- | --- |
| `fatorRaca` | `raca` | `descricao = lote.raca` | 1 | mantença (etapa 3) |
| `fatorCompensatorio` | `compensatorio` | `lote.compensatorio` | 1 | mantença (etapa 3) |
| `fatorAditivo` | `aditivos` | `dieta.aditivoNome` | 1 | NEm (etapa 1) |
| `fatorImplante` | `implante` | `lote.implante` | 1 | energia de ganho (etapa 5) |
| `fatorGec` | `gec` | `"{tamanhoCorporal}_{categoria}"` onde `tamanhoCorporal` = `fator` da tabela `tamanhoCorporal` (padrão 5) | 1 | peso equivalente (etapa 6) |
| `perdas` | `parametros` | `descricao = "perdas_cocho"` (valor em %) | 2 % | consumo efetivo (etapa 2) |

Valores do seed (`utils/seedTabelasAuxiliares.ts`):

| Tabela | Valores |
| --- | --- |
| Raça | Nelore 0,89 · Outros Zebuínos 0,89 · F1 Britânico 0,94 · F1 Continentais 0,96 · F1 Holandês 1,1 · Sintéticas 0,96 · Britânicas 1 · Continentais 1,05 · Cont. dupla apt. 1,1 · Holandês 1,2 |
| Implante | Nenhum 0,95 · Simples 1 · Combinação Simples 1,02 · Combinação Agressiva 1,084 |
| Compensatório | Intenso 1,2 · Moderado 1,1 · Ausente 1 |
| Aditivos | Nenhum 1 · Monensina 1,12 · Salinomicina 1,12 · Lasolicida 1,06 (os mesmos da planilha) |
| Tamanho corporal | 3 (Gir pequeno) … 9 (Holandês, Chianina, Charolês) — o `fator` é o próprio número |
| GEC | 36 combinações TC 1–9 × categoria: ex. TC5: Macho castr. 1,00 · Macho inteiro 0,83 · Novilhas 1,25 · Vacas 1,25; TC9: 0,83 · 0,69 · 1,04 · 1,04 |
| Categoria | Macho castr. 1,2 · Macho inteiro 1,1 · Novilhas 1 · Vacas 1 (informativo; não entra na fórmula) |
| Parâmetros | `perdas_cocho` 2 (%) |

Onde é usado: **GMD real** diário na descarga (`cmsAnimal = totalMS realizado do lote / qtdAnimais`, `pesoVivo = pesoMedio projetado`), exibido no `DescargaModal`, gravado em `msPorLote[].gmdReal` (4 casas) e consumido pelo dashboard, análise de lote, relatório histórico e copiloto.

---

## 3. Leitura de cocho — ajuste do CMS

`src/app/(app)/leitura.tsx` · `agentTools.ts::registrar_leitura_cocho`

Constantes: `CMS_INICIAL = 1,3 %` (lotes sem histórico), `CMS_BASE = 2,6 %`.

### 3.1 Base do dia
Para cada lote, o CMS de partida (`cmsBase`) é, em ordem de prioridade:
1. CMS de **ontem** em `historicoMapaTrato.msPorLote` — `cmsRealizado` (padrão) ou `cmsPrevisto`, conforme `config/app.baseCmsLeitura`;
2. `cmsNovo` da última leitura anterior a hoje;
3. `CMS_INICIAL`.

O CMS exibido (`cmsAtual`) é o `cmsNovo` da leitura de hoje, se existir; senão `cmsBase`.

### 3.2 Nota (1–5)
```
cmsNovo = round4( cmsBase + CMS_BASE × (fator − 1) )
```
Remarcar a nota sempre parte de `cmsBase` (não acumula). Fatores do seed: 1 → 1,10 · 2 → 1,03 · 3 → 1,00 · 4 → 0,97 · 5 → 0,90.

Exemplos com base 1,3 %: nota 1 → 1,56 %; nota 3 → 1,30 %; nota 5 → 1,04 %.

### 3.3 Ajuste fino
```
cmsNovo = round4(cmsAtual ± 0,01)     (rejeitado se ≤ 0; gravado com fator 0)
```

### 3.4 Repetir previsto
```
cmsNovo = cmsPrevisto de ontem        (gravado com nota "Repetir Previsto", fator 1)
```

### 3.5 Alertas
```
limiteMax = cmsPrevistoOntem × max(fatores das notas)   (padrão 1,10)
limiteMin = cmsPrevistoOntem × min(fatores das notas)   (padrão 0,90)
cmsRealizadoOntem > limiteMax → alerta "acima"
cmsRealizadoOntem < limiteMin → alerta "abaixo"
```

### 3.6 Prioridade do CMS no mapa de trato (`fetchMapaTratoData`)
1. Leitura de **hoje** (`cmsNovo > 0`);
2. CMS de ontem do histórico (realizado ou previsto, conforme configuração);
3. `cmsNovo` da última leitura anterior;
4. `CMS_INICIAL`.

---

## 4. Mapa de trato — previsão

`utils/mapaTratoCalc.ts::buildCalcData(roteiros, dietas, insumos, lotesByPiquete, capacidadeVagao, fatores)`

Para cada roteiro ativo (ordenado por `numero`), com sua dieta:

### 4.1 Por lote (piquete do roteiro)
```
qtdAnimais = calcQtdAtual(movs)
pesoMedio  = calcPesoMedio(movs, gmdEstimado)
msLote     = qtdAnimais × pesoMedio × (cmsAtual / 100)              kg MS/dia
moLote     = msLote / (percentualMS_dieta / 100)                     kg MO/dia   (0 se %MS ≤ 0)
```

### 4.2 Totais e tratos
```
totalMS    = Σ msLote
totalMO    = totalMS / (percentualMS_dieta / 100)
numTratos  = totalMO > 0 ? max(minTratos, ceil(totalMO / capacidadeVagao)) : 0
moPerTrato = totalMO / numTratos
msPerTrato = totalMS / numTratos
```

### 4.3 Insumos por trato
```
para cada insumo da dieta (percentual na base MS):
    msInsumo = msPerTrato × (percentual / 100)
    moInsumo = msInsumo / (percentualMS_insumo / 100)     (percentualMS padrão 100)
aguaPrevista = max(0, moPerTrato − Σ moInsumo)
```

### 4.4 Descarga prevista por piquete
```
previsto_piquete = moLote / numTratos
```

### 4.5 Embarques agendados para hoje (`fetchMapaTratoData`)
```
agendadoHoje = Σ quantidade (status = "agendado", data = hoje)
agendadoHoje ≥ qtdAtual (> 0)  → lote sai do cálculo do dia (embarque total)
0 < agendadoHoje < qtdAtual    → movimentação sintética "Saida" em memória
                                 (quantidade = agendadoHoje, pesoMedio = calcPesoMedio atual)
```
Lotes inativos ou sem piquete são ignorados. Dieta inexistente → roteiro com zeros.

---

## 5. Carga e descarga — realizado

### 5.1 %MS final da carga
`mapa-trato.tsx`, `tratador.tsx`, `CargaModal.tsx`
```
totalMSRealizada = Σ (realizado_insumo × percentualMS_insumo / 100)      (todos os tratos)
totalMORealizada = Σ realizado_insumo + Σ aguaRealizada
percentualMSFinal = totalMORealizada > 0 ? totalMSRealizada / totalMORealizada × 100 : 0
```

### 5.2 Custo da carga
```
custoTotal = Σ_insumo (Σ realizado nos tratos × precoMedio_insumo)
```
`precoMedio` é o MPM do insumo no momento (§7.2). A saída de estoque é gravada em `insumos/{id}/saidas` com `precoKg = precoMedio`, `origem: "mapa-trato"`, um documento por insumo/roteiro/dia (`setDocument`, idempotente).

### 5.3 Custo por lote
```
após a carga:    custo_lote = custoTotal × (moLote / totalMO)
após a descarga: custo_lote = custoTotal × (realizadoDescarga_lote / Σ realizadoDescarga)
                 (só recalculado se Σ realizadoDescarga > 0 e custoTotal > 0)
```

### 5.4 MS por lote na descarga (`msPorLote`)
Só calculado quando `percentualMSFinal > 0`.
```
totalMO_lote  = Σ realizado das descargas cujo piqueteId = lote.piqueteId   (todos os tratos)
totalMS_lote  = totalMO_lote × (percentualMSFinal / 100)
cmsPrevisto   = lote.cmsAtual
cmsRealizado  = (qtd > 0 e pesoMedio > 0 e totalMO_lote > 0)
                ? totalMS_lote / (qtdAnimais × pesoMedio) × 100 : 0
cmsAnimal     = totalMS_lote / qtdAnimais
gmdReal       = round4( calcGmdNRC(cmsAnimal, pesoMedio, ndt_dieta, fatores) )
```
Campos gravados: `loteId, loteNumero, piqueteNome, totalMO, previsto (= moLote), totalMS, cmsPrevisto, cmsRealizado, gmdEstimado, gmdReal`.

---

## 6. Dashboard (`home.tsx`) — consumo por cabeça

Com `totalMO_ontem` e `totalMS_ontem` do `msPorLote` de ontem e `qtdOntem = calcQtdNaData(movs, ontem)`:
```
consMOCab = totalMO_ontem / qtdOntem
consMSCab = totalMS_ontem / qtdOntem
cmsPctPV  = pesoHojeProjetado > 0 ? consMSCab / pesoHojeProjetado × 100 : cmsAtual
```
Previsto para hoje (com `cmsPrevPct` = CMS vigente e `%MS` da dieta do roteiro do lote):
```
consMSCabPrev = pesoMedioAtual × (cmsPrevPct / 100)
consMOCabPrev = consMSCabPrev / (percMSDieta / 100)
cmsPctPVPrev  = consMSCabPrev > 0 ? cmsPrevPct : 0
cmsPctPVMedio = média de cmsRealizado (> 0) de todos os dias do lote
```
KPIs: `lotesAtivos = count(ativo)`, `totalAnimais = Σ qtdAtual`, `entradas = Σ Entradas`, `vendas = Σ Saídas "Venda"`, `mortes = Σ Saídas "Morte"`.

---

## 7. Insumos: estoque, custo, autonomia, MS

### 7.1 Estoque
`InsumoCard.tsx::calcularEstoque`
```
estoque = Σ compras.quantidade − Σ saidas.quantidade
```

### 7.2 Preço médio ponderado móvel (MPM)
`InsumoCard.tsx::calcularPrecoMedio` · `mapaTratoCalc.ts::fetchMapaTratoData`
```
eventos = compras (E) ∪ saídas (S), ordenados por data
E: estoque += qtd;  valorTotal += qtd × precoKg
S: se estoque ≤ 0 → ignora
   avg = valorTotal / estoque
   valorTotal −= qtd × avg;  estoque −= qtd
   se estoque < 0 → estoque = 0, valorTotal = 0
precoMedio = estoque > 0 ? valorTotal / estoque : 0
```

### 7.3 Autonomia de estoque
`utils/insumoAutonomia.ts`
```
consumoUltimoDia = Σ quantidade das saídas na data mais recente
autonomiaDias    = consumoUltimoDia > 0 ? estoque / consumoUltimoDia : null
estoqueBaixo     = autonomiaDias ≠ null e autonomiaMinimaDias > 0 e autonomiaDias ≤ autonomiaMinimaDias
```
No dashboard o alerta de estoque baixo só considera os **insumos em uso** (ver 7.4); o destaque no card da tela de Insumos continua valendo para todos.

### 7.4 Conferência de MS vencida (dashboard)
```
insumosEmUso = insumos com inclusão > 0 em dieta ativa que está em roteiro ativo
               (utils/dietaCalc.ts → insumosEmUsoNosRoteiros; `ativo` ausente = ativo)

tempoMS (parâmetro, dias) > 0, só para insumosEmUso:
   insumo com materiaSecaVariavel e sem conferência finalizada → vencido
   floor((hoje − dataUltimaConferenciaFinalizada) / 1 dia) ≥ tempoMS → vencido
```

### 7.5 Conferência de MS por secagem
`utils/materiaSecaCalc.ts` — verificado por `scripts/verificar-conferencia-ms.ts`
```
pesoLiquido(p)      = pesoBruto − tara                               (gramas)
pesoInicialLiquido  = pesoInicialBruto − tara    (≤ 0 → %MS = null)
%MS etapa           = round1( pesoLiquido(etapa) / pesoInicialLiquido × 100 )
tempo sugerido      = 60 min na 1ª pesagem, 10 min nas seguintes
tempoAcumulado      = Σ tempoMin até a etapa
estabilizou         = pesoBruto(última) = pesoBruto(penúltima)
%MS final           = %MS da última pesagem
```
Exemplo real: tara 1 306 g, inicial 1 605 g (líquido 299 g), pesagens 1 510 → 1 490 → 1 480 → 1 480 g ⇒ 174 g líquido ⇒ **58,2 %**.

**MS vigente do insumo** (`msVigente`): `percentualMS` da conferência **finalizada** (`finalizada !== false`) de data mais recente; em empate, a última gravada. Sem conferência finalizada mantém o valor atual.

### 7.6 Custo da dieta (R$/kg MS)
`dietas.tsx::calcularCustoKgMS`
```
para cada insumo da dieta (ignora %MS ≤ 0 ou sem compras):
    precoMedioMO = Σ(qtd × precoKg) / Σ qtd          (média ponderada das compras)
    precoKgMS    = precoMedioMO / (percentualMS_insumo / 100)
    custo       += (percentual_na_dieta / 100) × precoKgMS
```

### 7.7 %MS automática da dieta
`utils/dietaCalc.ts::calcMSDietaBaseMS` (usado por `DietaFormModal.tsx`, toggle *Manter MS*)

As dietas são formuladas no RLM com inclusões em **base de matéria seca**, então a MS da mistura é a média harmônica, não a média ponderada:
```
msDieta = Σ p_i / Σ (p_i / percentualMS_i)        (itens com p_i > 0 e MS_i > 0; 2 casas)
```
Exemplo: silagem 40 % (36,5 % MS), milho 22,5 % (87 %), DDG 34,4 % (90 %), núcleo 2,95 % (100 %), ureia 0,15 % (99 %) → **56,57 %** (a média ponderada daria 68,23 %, que seria o valor correto apenas se a inclusão fosse em matéria natural).

A água adicionada no vagão não entra nesse cálculo: no app ela não é insumo, e a diferença entre o `percentualMS` gravado na dieta e a MS dos insumos é o que o mapa de trato prevê como água (§4.3). Dietas com água na formulação (ex.: planilha SOL, R4-TERM 60,6 % com água × 79,9 % sem) devem ter o valor ajustado manualmente.

**Toggle "Manter MS" = Sim** grava `manterMS: true` na dieta. Nesse caso o `percentualMS` gravado é só o retrato do cadastro: `buildCalcData` (mapa de trato / tratador) e o dashboard recalculam a MS vigente com `utils/dietaCalc.ts::resolverMSDieta`, usando a MS **atual** de cada insumo (que muda a cada conferência), e `aguaPrevista` é fixada em 0. Sem isso uma conferência que altere a MS de um insumo deixaria a dieta travada no valor antigo e a diferença apareceria como água a adicionar. Dietas antigas sem o campo seguem o valor gravado até serem salvas de novo (o modal infere o toggle comparando o gravado com o recalculado).

Validações: soma dos percentuais = 100 (± 0,01); NDT entre 0 e 100.

---

## 8. Análise de lote (`analise-lote.tsx`)

Com `dailyData` = dias de `historicoMapaTrato` em que o lote tem `custoPorLote` ou `msPorLote`, `cabecas_d` = animais do lote no dia (`loteCalcCore.ts::calcQtdNaData`, movimentações com data ≤ dia) e `custoOperacional` = custo operacional do lote (R$/cab/dia) — o informado no cadastro do lote ou, sem ele, o parâmetro `custo_operacional` (`loteCalcCore.ts::custoOperacionalDoLote`; zero no lote é valor, não ausência). Todas as médias por cabeça são **ponderadas por animais-dia** — o lote muda de tamanho ao longo do período, e dividir pela quantidade atual distorceria o passado (ex.: lote que entrou com 120 e hoje tem 42).
```
dias válidos      = custoLote_d > 0 e cabecas_d > 0
custoDiaMedia     = Σ custoLote_d / Σ cabecas_d + custoOperacional
custoDia5Dias     = idem, últimos 5 dias válidos
custoDiaHoje      = custoLote_último / cabecas_último + custoOperacional
cmsHoje           = último cmsRealizado > 0
cmsMedia          = Σ (cmsRealizado_d × cabecas_d) / Σ cabecas_d        (dias com cmsRealizado > 0)
consMOCab         = totalMO do último dia / cabecas desse dia
gmdRealUltimo     = gmdReal do último dia
pesoConsumo       = pesoEntrada + Σ gmdReal_d
gráficos          : consumoMS_d = totalMS_d / cabecas_d ; custoMSAnimalDia_d = custoLote_d / cabecas_d
layout            : espaçamento = (larguraPlot − 2×12) / (n − 1); rótulo do eixo X a cada ceil(38 px / espaçamento) pontos;
                    se n × 3 px > larguraPlot, agrupa k = ceil(3n / larguraPlot) dias consecutivos e plota a média do bloco
```

---

## 9. Faturamento do lote (`lotes.tsx::fetchFinanceiro` + `FaturamentoModal`)

Por dia com `custoPorLote` do lote:
```
kgMS = msPorLote[lote].totalMS se existir
       senão totalMS_dia × (custo_lote / custoTotal_dia)     (fallback proporcional; 1/numLotes se custoTotal = 0)
custoAcumulado = Σ custo_lote
```

---

## 10. Relatório histórico (`services/relatorioHistoricoLotes.ts`)

Por (lote, dia):
```
quantidade          = entradas − saídas com data ≤ dia
consumoMS           = totalMS / quantidade
consumoPrevistoMO   = previsto / quantidade
consumoRealizadoMO  = totalMO / quantidade
faturamento         = custo do dia
evolucaoPeso        = pesoEntrada + Σ gmdReal (> 0) até o dia
```

---

## 11. SISBOV — numeração e conferências

`src/services/sisbov.ts` — verificado por `scripts/verificar-sisbov.ts`

### 11.1 Dígito verificador
```
base14 = 14 primeiros dígitos
soma   = Σ dígito_i × peso_i, pesos 2,3,…,9,2,3,… da direita para a esquerda
dv     = 11 − (soma mod 11);  se dv ≥ 10 → 0
válido ⇔ 15 dígitos e dv(base14) = dígito 15
```

### 11.2 Manejo e sequência
```
manejo(sisbov)            = sisbov[8..13]   (6 dígitos, posições 9–14)
sisbovByIndex(inicial, i) = (BigInt(base14_inicial) + i) com 14 dígitos + dv recalculado
totalSisbov(ini, fim)     = base14_fim − base14_ini + 1
```
Pedido de brinco: `utilizados = proximoIndice`, `disponiveis = brincosTotal − proximoIndice`, `proximoBrinco = sisbovByIndex(sisbovInicial, proximoIndice)`. Anular consome um índice e registra em `anulados[]`.

### 11.3 Conferência do chip
```
chipConfere ⇔ chipRfid[-4:] = manejo[-4:]
```

### 11.4 Faixa etária da GTA → data de nascimento
```
parseFaixaEtaria: "13 A 24 MESES" → [13,24]; "ACIMA DE 36 MESES" → [36,36] aberta;
                  "ATÉ 12 MESES" → [0,12]; "24 MESES" → [24,24]
meses = aberta ? minMeses : (minMeses + maxMeses) / 2
dataNascimento = dataEmissaoGTA − floor(meses) meses (preservando o dia, limitado ao último dia do mês)
                 − round(fração × 30,4375) dias
```

### 11.5 Faixas do processo (`services/faixasProcesso.ts`)
```
previsto_faixa  = Σ quantidade dos grupos da GTA com a mesma faixa (todas as GTAs do processo)
dataNascimento  = calculada com a GTA de emissão mais recente
sexo            = "ambos" se divergir entre GTAs
manejados_faixa = count(eventos tipo "cadastro" com faixaEtaria = label)
restam          = max(0, previsto − manejados);  completa ⇔ manejados ≥ previsto
pendências      = faltas ("faltam N de P"), excessos ("N a mais que o declarado"),
                  faixas manejadas que não existem nas GTAs
ok ⇔ sem pendências
```

### 11.6 Fechamento (`services/fechamentoProcesso.ts`)
```
pronto   ⇔ conferência ok e animais.length > 0
previsto = Σ previsto das faixas (ou totalAnimaisPrevisto do processo)
avisos   = terceiros por dono, mistura próprio/terceiro, sem peso, sem chip RFID,
           sem destino (metadados.localId), processo sem GTA
```

### 11.7 Embarque (`services/embarque.ts`)
```
liberado ⇔ nenhum animal com proprietario.tipo = "terceiro"
porProprietario agrupado por cpfCnpj ?? nome, ordenado por quantidade desc
```

### 11.8 Conferência de lote de GTAs (`gtaParser.ts::conferirLoteDeGtas`)
Avisos quando há mais de um `procCodigoMapa`, mais de um `destCodigoMapa` ou `serie+numero` repetidos.

---

## 12. Eventos e sanidade

### 12.1 GMD do animal (`services/eventoUtils.ts::gmdDosEventos`)
```
pesagens = eventos tipo "pesagem" com peso, do mais recente ao mais antigo
< 2 pesagens → null
dias  = max(1, round((última.dataHora − primeira.dataHora) / 1 dia))
gmdKg = (última.peso − primeira.peso) / dias
```
Classificação (`animal-detalhe.tsx`): ≥ 1,5 **ótimo** · ≥ 1,0 **bom** · ≥ 0,5 **regular** · abaixo **ruim**.

### 12.2 Linha do tempo
- `semEstornados`: remove eventos `estorno` e os eventos por eles apontados (`eventoEstornadoId`).
- `maisRecentePrimeiro`: ordena por `dataHora` desc, desempate por `criadoEm` desc.
- `agruparPorMomento`: agrupa por `dataHora|processoId`.

### 12.3 Protocolos (`services/protocoloUtils.ts`)
```
carenciaAte = dataAplicacao + carenciaDias     (ISO)
proximaEm   = dataAplicacao + repetirEmDias
carenciaAtiva(eventosSanitarios, hoje) = maior `reentrada` futura, ou null
```

### 12.4 Validação de pesagem (`pesagemFirestoreService.ts::validarPesagem`)
`animalId` obrigatório; SISBOV válido (DV); `peso > 0`, `≥ 50 kg`, `≤ 1 500 kg`; `dataHora`, `leituraChip.timestamp` e `leituraPeso.timestamp` presentes. Pesagem sem chip lido grava `leituraChip.valido = false` e `dispositivoId = "manual"`.

### 12.5 Relatório de pesagens
```
mediasPeso.geral = Σ peso / nº eventos "pesagem" com peso > 0 no período
erros            = eventos sem peso válido
```

### 12.6 Contador do processo (`BrincoService`)
```
incrementar: animaisManejados += 1; status = manejados ≥ totalPrevisto ? "concluido" (+dataConclusao) : "em_andamento"
decrementar: animaisManejados = max(0, manejados − 1); mesma regra de status
```

---

## 13. Dispositivos de pesagem (parsing)

`services/bluetoothService.ts`
- **Balança** (BPB 085 / ACR HD Easy via Nordic UART): linha ASCII `+0000.0;Z;1;\r\n`. Regex `^\+(-?\d+(?:\.\d+)?);([A-Za-z])` → `peso`, status `I`/`U` = instável, demais (`E`/`Z`) = estável. Polling do comando de peso a cada 700 ms (a balança não envia espontaneamente).
- **Leitor RFID XRS2i**: EID decimal de 15 dígitos terminado em `\r\n`; `valido ⇔ /^\d{15}$/`; sinal = RSSI do dispositivo BLE.
- Web Serial (`serialService.web.ts`): comando `;peso\r\n`, polling 700 ms.

---

## 14. Combustível

`src/app/(app)/abastecimento.tsx`, `TanqueCard.tsx`
```
consumo        = (tipoMarcador ≠ "nenhum" e marcadorAtual > marcadorAnterior)
                 ? litros / (marcadorAtual − marcadorAnterior) : null     (L/km ou L/h)
novoNivelTanque = max(0, nivelAtual − litros)
percentualTanque = capacidade > 0 ? nivelAtual / capacidade × 100 : 0
alertaBaixo     ⇔ nivelAtual ≤ alertaNivelMinimo
validação       : marcadorAtual ≥ marcadorAnterior
totalLitros (histórico) = Σ litros do filtro
```

### 14.1 OCR (`services/ocrService.ts`, ML Kit)
- **Bomba**: procura `(\d+[\.,]?\d*)\s*(LITROS|LTS|LT|L)` ou o inverso (confiança *high*, valor entre 0 e 100 000); fallback: menor número < 10 000 (*low*).
- **Painel**: `(\d+[\.,]\d+)\s*(km|h|hrs)` ou `(\d{3,7}[\.,]\d{0,1})` (*high*); fallback: maior número de 3–7 dígitos (*low*).

---

## 15. Estimativa de peso por imagem

- **IA visual** (`services/aiWeightEstimation.ts`): modelo `claude-sonnet-4-20250514`, `max_tokens` 1024, prompt pede JSON `{pesoEstimado, confiancaMin, confiancaMax, escoreCondicaoCorporal (1–9), observacao}`; contexto opcional do lote (raça, categoria, tamanho corporal, peso projetado, GMD). Na web passa pelo proxy `/api/anthropic`.
- **Modelo local** (`services/localWeightEstimation.ts`): imagem redimensionada para 224×224, normalizada em [0,1]; saída única = peso.
  ```
  pesoEstimado = round1(saída)
  confiancaMin = round1(peso × 0,92);  confiancaMax = round1(peso × 1,08)      (±8 %)
  ```
  O decodificador JPEG atual é um placeholder (copia bytes brutos) — a inferência real depende de um decoder nativo.

---

## 16. Copiloto WhatsApp — regras embutidas

- `registrar_leitura_cocho` reproduz exatamente §3 (base do dia conforme `config/app`, `CMS_BASE`).
- System prompt orienta alertar GMD < 1,2–1,5 kg/dia, CMS fora de 1,8–3,2 % e insumo com < 15 dias de consumo.
- **Cron de alertas** (`api/cron/alertas.ts`): usa a última leitura de cada lote ativo com limites fixos `cmsAnterior × 0,9` e `× 1,1` — mais simples que os alertas da tela de leitura (que usam os fatores da tabela e o realizado × previsto de ontem).

---

## 17. Validadores (`utils/validators.ts`)

- **CPF**: 11 dígitos, rejeita sequências repetidas; DV1 = pesos 10…2 mod 11; DV2 = pesos 11…2 mod 11.
- **CNPJ**: 14 dígitos, rejeita repetidos; pesos `[5,4,3,2,9,8,7,6,5,4,3,2]` e `[6,5,4,3,2,9,8,7,6,5,4,3,2]`.

---

## 18. Resultado do lote (`utils/resultadoLote.ts`)

Fechamento de um lote com embarque, no modelo da aba "Pesagens" da planilha de controle (letras entre parênteses = colunas da aba). Verificado por `scripts/verificar-resultado-lote.ts` (`npm run verificar:resultado-lote`), que reproduz o Lote 2 da planilha. Aqui os percentuais são **frações** (0,02 = 2 %).

O **embarque** é a saída `Venda`; lote sem entrada ou sem `Venda` não tem resultado.

### 18.1 Período, peso e ganho
```
dataInicial (E) = média das datas de entrada, ponderada pela quantidade
dataFinal   (G) = média das datas de embarque, ponderada pela quantidade
pesoEntrada (F) = média ponderada do peso das entradas ;  pesoSaida (H) = idem, dos embarques
diasCocho   (L) = dataFinal − dataInicial
gmd         (J) = (pesoSaida − pesoEntrada) / diasCocho                  ← GMD real
diarias     (M) = Σ (últimoDia − data) × (+quantidade na entrada, −quantidade na saída)
                  últimoDia = maior entre hoje e a última movimentação (lote com saldo conta até hoje)
mortalidade     = mortes / animais entrados
```

### 18.2 Dias de trato (`montarDiasPorLote`)
`historicoMapaTrato.msPorLote` tem duas unidades:
- dias gravados pelo app: `totalMS`, `totalMO` e `previsto` são do **lote inteiro** → divididos pelos animais do dia (`calcQtdNaData`);
- dias migrados da planilha (têm `cmsKgCabDia`): `totalMO` e `previsto` já estão **por cabeça**, e o consumo de MS por cabeça é `cmsKgCabDia`.

Lote em dois documentos do mesmo dia (piquete em dois roteiros): vale o de maior `totalMO`; os custos somam.

Um dia entra nas médias de consumo (`consumoDoDiaVale`) se `cmsKgCab > 0`, se as saídas do dia não passam de 10 % dos animais do início do dia e se `cmsKgCab ≤ 4 %` do peso de saída. No dia do embarque o trato fica dividido pelos poucos animais que sobraram (a planilha marca 410 kg de MS por cabeça no dia do embarque do Lote 1) — o consumo desse dia é descartado, o **custo conta sempre**.

### 18.3 Consumo e eficiência
```
cmsKgCab          (P)  = média simples do CMS por cabeça nos dias válidos
cmsPctPV          (Q)  = cmsKgCab / ((pesoEntrada + pesoSaida) / 2)
perdas            (R)  = parâmetro perdas_cocho / 100        (PERDAS_COCHO_PADRAO se não cadastrado)
conversaoAlimentar(S)  = cmsKgCab × (1 − perdas) / gmd
eficienciaAlimentar(V) = gmd / (cmsKgCab × (1 − perdas))
gmdConsumo        (AM) = média do gmdReal nos dias válidos (dias sem ganho entram como zero)
desvioGmd              = gmdConsumo − gmd
realizadoPrevisto      = Σ MO realizada / Σ MO prevista      (dias com as duas)
```

### 18.4 Custos
```
custoAlimentar     (X)  = Σ custoPorLote do lote (todos os dias)
custoOperacional   (Y)  = diarias × custo operacional do lote
                          (o do cadastro do lote; sem ele, o parâmetro custo_operacional)
custoDiaria        (Z)  = (custoAlimentar + custoOperacional) / diarias
custoDiariaAlimento(AA) = custoAlimentar / diarias
custoCab           (AC) = custoTotal × (1 − diariasDeOutros / diarias) / abatidos
    diariasDeOutros = Σ quantidade × (data da saída − dataInicial)   (saídas que não são venda nem morte)
                    + saldo × (últimoDia − dataInicial)
custoKgGanho            = custoCab / (pesoSaida − pesoEntrada)
custoKgMS               = Σ custo / Σ (cmsKgCab × cabeças)          (dias válidos com custo)
```
Com só vendas e mortes, `custoCab` é o da planilha (custo total ÷ abatidos). Com transferência, não adaptação ou saldo, quem não foi abatido leva a parte dele no custo — a planilha divide tudo pelos abatidos.

### 18.5 Carcaça e financeiro
A saída `Venda` pode trazer o peso de carcaça (`pesoCarcaca`, kg/cab) e o valor da arroba (`valorArroba`) do embarque — ambos opcionais. Vale o informado; o embarque sem o dado usa a estimativa dos parâmetros da tela: rendimento de abate (padrão 54 % machos e 51 % fêmeas — categorias com "novilha", "vaca" ou "fêmea") e preço da arroba (0 = sem preço). A carcaça de **entrada** é sempre estimada (padrão 50 %).
```
por embarque:
  carcaça = pesoCarcaca informado (> 0)  senão  pesoMedio × rendimento estimado
  preço   = valorArroba informado (> 0)  senão  preço dos parâmetros

pesoCarcaca       (I)  = Σ (carcaça × quantidade) / abatidos
rendimentoSaida   (O)  = pesoCarcaca / pesoSaida
precoArroba       (AE) = Σ (preço × carcaça × quantidade) / Σ (carcaça × quantidade)   (embarques com preço)
arrobasProduzidas (T)  = pesoCarcaca / 15 − pesoEntrada × rendimentoEntrada / 15
conversaoMSArroba (U)  = diasCocho × cmsKgCab / arrobasProduzidas
custoArrobaProduzida(AB) = custoCab / arrobasProduzidas
ganhoCarcacaDia   (AR) = arrobasProduzidas × 15 / diasCocho
rendimentoGanho        = arrobasProduzidas × 15 / (pesoSaida − pesoEntrada)
valorVendaCab          = precoArroba × pesoCarcaca / 15
receitaCab        (AF) = precoArroba × arrobasProduzidas
lucroCab          (AJ) = (precoArroba − custoArrobaProduzida) × arrobasProduzidas
margem            (AH) = lucroCab / (arrobas no abate × precoArroba)
margemMes         (AI) = margem × 30,5 / diasCocho
```
`fracaoCarcacaInformada` e `fracaoPrecoInformado` são a parte dos abatidos com o dado informado no embarque; `origemDoDado` as traduz em *informado* (todos), *estimado* (nenhum) ou *parcial*, que é como a tela e o Excel rotulam os indicadores. O formulário só aceita carcaça entre 35 % e 70 % do peso médio do embarque (`RENDIMENTO_CARCACA_MINIMO` / `MAXIMO`).

### 18.6 Consolidação (`consolidarResultados`)
Vários lotes como se fossem um: pesos, dias de cocho e arrobas ponderados pelos **abatidos**; consumo e GMD pelo consumo, pelas **diárias**; GMD, conversão e custos saem dos **totais** (não da média dos indicadores de cada lote). Lote sem o indicador (zero) fica fora da média. O lucro por cabeça considera só os lotes com valor da arroba (`lotesComPreco`), e `fracaoCarcacaInformada` é ponderada pelos abatidos.

---

## 19. Estoque de insumos da lavoura (`utils/estoqueLavoura.ts`)

Módulo iAgri. Verificado por `scripts/verificar-estoque-lavoura.ts` (`npm run verificar:estoque-lavoura`). As quantidades das movimentações são sempre **positivas**, na unidade do insumo; o sinal vem do tipo (`sinalDaMovimentacao`: entrada = +1, aplicação e saída = −1).

### 19.1 Posição de estoque (`calcularPosicoes`)
```
saldo    = Σ entradas − Σ aplicações − Σ saídas        (arredondado a 6 casas)
aplicado = Σ aplicações          saidas = Σ saídas     entradas = Σ entradas
```
As movimentações são percorridas em ordem cronológica (`ordenarMovimentacoes`): data, depois entrada antes das baixas no mesmo dia (mesma convenção do estoque do iConfi), depois ordem de lançamento (`criadoEm`, `id`).

### 19.2 Custo médio ponderado móvel
```
entrada com valor:  custoMedio = (saldoAntes × custoMedio + quantidade × valorUnitario) / (saldoAntes + quantidade)
                    se saldoAntes ≤ 0 ou ainda não há custo → custoMedio = valorUnitario
entrada sem valor:  não altera o custo (entra pelo custo vigente)
baixas:             não alteram o custo
valorEstoque      = saldo × custoMedio      (0 se saldo ≤ 0; null se há saldo e nenhuma entrada teve valor)
```
O resumo da tela soma `valorEstoque` e conta à parte os produtos com saldo e sem custo (`semCusto`).

### 19.3 Extrato (`montarExtrato`)
Mesma ordenação, acumulando o saldo **por insumo**; o último saldo de cada produto é o `saldo` de `calcularPosicoes`. A tela inverte a lista (mais recentes primeiro) e filtra depois, para o "estoque após" não depender do filtro.

### 19.4 Situação (`situacaoEstoque`)
```
saldo < 0                          → negativo
saldo = 0                          → zerado
estoqueMinimo > 0 e saldo ≤ mínimo → baixo
caso contrário                     → ok
```
`resumirEstoque` conta produtos, com estoque (saldo > 0), baixos, zerados e negativos. O filtro "Sem estoque" da tela reúne zerados e negativos.

### 19.5 Baixas e dose
```
falta          = quantidade − (saldoAtual + quantidadeJaLancada)     (faltaEmEstoque; > 0 pede confirmação)
dosePorHectare = quantidade / areaHa                                 (null sem área)
```
`quantidadeJaLancada` é a quantidade original da movimentação em edição, devolvida ao saldo antes de comparar. `validarLancamento` exige data, ao menos um produto com quantidade > 0, sem produto repetido, talhão na aplicação e motivo na saída; valor unitário e área, quando digitados, precisam ser maiores que zero. `parseNumero` aceita o formato brasileiro (`1.234,5` → 1234,5).

---

## 20. Cobrança do boitel (`utils/cobrancaBoitel.ts`)

Quanto o dono dos animais deve pelo período do lote de modalidade Boitel no confinamento, e quanto falta receber. Verificado por `scripts/verificar-boitel.ts` (`npm run verificar:boitel`), que também cobre o acesso restrito à tela.

### 20.1 Permanência (`calcularPermanencia`)
Mesma convenção de diárias do Resultado Lote (§18.1): cada animal conta do dia em que entra até a véspera do dia em que sai; com saldo no lote, conta até hoje (**hoje não entra** — a cobrança vai até ontem).
```
diarias        = Σ animais no lote × dias de cada intervalo entre movimentações     (animais-dia)
diasComAnimais = Σ dias dos intervalos em que o lote tinha ao menos um animal
animais        = saldo atual
```

### 20.2 Cobrança (`calcularCobrancaBoitel`)
```
alimentacao   = Σ custoPorLote do lote      (comida — o mesmo custo alimentar do Faturamento e do Resultado Lote)
operacional   = diarias × custo operacional do lote      (cadastro do lote; sem ele, parâmetro custo_operacional)
boitel        = diarias × custoBoitel
diariaApurada = (alimentacao + operacional + boitel) / diarias                       (R$/cab/dia)

valorDiarias  = alimentacao + operacional + boitel
adicional     = diasComAnimais × custoAdicionalDia     (R$/dia do lote inteiro, independe da quantidade de animais)
total         = valorDiarias + adicional
recebido      = Σ recebimentos
saldo         = total − recebido                       (negativo = recebido a mais)

boitelAcordado = diarias × custoBoitelAcordado         (informativo — já está dentro de `boitel`)
```
O **custo boitel acordado** é a parcela do custo boitel combinada como diária do boitel (na planilha de faturamento, "Diárias Boitel - R$ 3,00"; o restante do custo boitel é o financeiro). É só informação para o dashboard: **não entra na cobrança** e não muda `valorDiarias`, `diariaApurada` nem `total`. O **adicional soma por fora** da diária. `estaQuitado`: `total > 0` e `saldo < 0,005` (abaixo de meio centavo é resto de arredondamento).

`lerValorDigitado` aceita o formato brasileiro (`1.234,50`, `2,50`, `R$ 3,00`) e devolve `null` para campo vazio e `NaN` para texto inválido; `formatarMoeda` e `valorParaCampo` fazem o caminho de volta.
