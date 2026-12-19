# Ciclo de auto-melhoria

O Kore mantém uma automação periódica que pesquisa melhorias na internet, aplica o que é seguro no próprio código e registra tudo para a próxima abertura.

## Como funciona

- **Automação**: `Auto-melhoria Kore (pesquisa + apply)` (`aut_28c50c36f001To8Dl4a1rfIglB`), gatilho `every 3 hours`, ação `prompt` em subagente `general`.
- A cada rodada o subagente:
  1. pesquisa na internet (GitHub, changelogs, fóruns, YouTube) melhorias de performance e features com evidência concreta;
  2. mapeia o repositório com busca escopada (`rg`, nunca varredura recursiva da raiz);
  3. aplica melhorias pequenas e seguras com backup `<arquivo>.bak-AAAAMMDD`, `compileall` e testes afetados;
  4. registra cada achado em `%LOCALAPPDATA%\Kore\logs\self-improve.log` (JSONL: fonte, achado, ação `aplicado|proposto|descartado`, arquivos, evidência);
  5. ensina lições via `self_improve learn`, que aparecem no contexto do agente na próxima abertura.
- **Canal ao reabrir**: o log em `%LOCALAPPDATA%\Kore\logs\` (visível pelo painel de logs do daemon) + lições injetadas na sessão.

## Guardrails

- Nunca toca em segredos/credenciais; nunca apaga ou desabilita testes; nunca faz `git push`/`reset`/`rebase`.
- Só altera `%LOCALAPPDATA%\Kore` dentro da pasta `logs`.
- Se nada relevante aparecer, registra "nada novo relevante" e não força mudanças.

## Operar

- Pausar: `automation.pause` com o id acima. Retomar: `automation.resume`. Remover: `automation.delete`.
- Ajustar frequência: remover e recriar com outro `trigger`.
