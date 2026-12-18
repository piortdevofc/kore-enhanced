# Kore Enhanced

Versão aprimorada do [Kore](https://github.com/RyanNXZ9/Kore) (desktop OpenCode fork): correções de bugs, subagentes estáveis, visual de shell mais limpo e um modo lite para PCs fracos.

Este repositório documenta o que mudou e guarda os plugins de UI que implementam parte das melhorias. O código-fonte completo do Kore não é versionado aqui (a árvore inclui `node_modules` e binários maiores que o limite do GitHub).

## O que mudou

### 1. Subagentes sem erro
- **Causa raiz:** o pool de modelos gratuitos `hy4`/`deepseek` esgotava e todo subagente morria com `Free usage limit reached`.
- **Correção:** `general`, `explore`, `plan` e `analisador` passaram a usar `opencode/subq-savant-1.4-free` (validado, inclusive executando ferramentas).
- **Robustez:** adicionado `experimental.fallback.models` (`subq-savant` → `deepseek-v4.1-flash-free#max`) e `experimental.subagent_depth: 2`.
- **Resultado:** 20 subagentes em paralelo rodaram e entregaram seus mapeamentos.

### 2. Plugins quebrados corrigidos
`cursor-gateway` e `session-continuity` usavam a API antiga de plugins (`import { tool } from "@opencode/plugin"`) e nem carregavam:
- Migrados para `Plugin.define({ id, setup })` + `ctx.tool.transform(...)`.
- Shim de compatibilidade converte os schemas legados em JSON Schema (optional/describe não-enumeráveis, required correto, suporte a enum/array/record/union).
- Corrigidas funções ausentes em `core.mjs` (`resolveConfigPath`, `readJsonSafe`) e import de `node:fs`.
- **Validado ao vivo:** as 13 ferramentas voltaram ao runtime; `continuity_status` e `cursor_status` respondem `{"ok": true}`.

### 3. Shell visual: arquivos + passos (plugin `shell-visual`)
Em vez do dump massivo de shell, a saída vira um card com:
- chips dos arquivos criados/alterados (com ação: criado, alterado, visto);
- cada passo do comando explicado (o que faz e por quê);
- a saída bruta completa continua disponível num toggle.

O parser entende heredocs, redirecionamentos (`>`, `>>`), `tee`, `touch`, `mkdir`, `cp/mv`, `sed -i`, `curl -o`, `Set-Content`/`Out-File`, escrita inline em Python/Node, e ignora falsos positivos (tracebacks, `git status`, `pip install`).

### 4. Modo lite (plugin `lite-mode`)
Para PCs fracos, sem perder a animação de "trabalhando":
- desliga `backdrop-filter` (vidro), blurs decorativos, transições de blur e animações infinitas de paint (gradiente/máscara);
- mantém o shimmer do indicador de trabalho (que usa apenas transform/opacity);
- botão flutuante ⚡ para ligar/desligar, estado persistido no navegador.

### 5. Correções no daemon
- `/kore.js` escrevia resposta dupla (200 sem `return`, seguida de 404) - corrigido.
- Descoberta de modelos free rodava síncrona no caminho da request (27 s a frio): agora roda em thread própria, com backoff exponencial em falha, timeout de 60 s e cache sem envenenamento.
- `lite_mode` integrado ao `DEFAULT_SETTINGS`, com switch na aba Configurações do painel e aplicação do atributo `data-kore-lite` no polling.

### 6. Testes
- Suíte Python: 150 testes passando.
- 3 testes desatualizados corrigidos para o contrato atual (UA via `kore_wire`, `rotate(reason=...)`).
- 1 caso documentado como obsoleto: o request de plano vazio leva 106 s → 503 por esgotamento de retries quando o upstream é inalcançável (política de retry atual, não hang).

### 7. Artefato
O daemon `KoreEngine.exe` foi recompilado com PyInstaller embutindo todas as correções:
- `dist/KoreEngine.exe` - 19.674.260 bytes
- SHA-256 `B7E21F54CE67F7ADDF53D51DF4F6D2D4D1DB368D3C7484E913BEEAD52C51F0BB`

## Como aplicar

- **Plugins de UI:** copiar as pastas de `plugins/` para `%LOCALAPPDATA%\Kore\plugins\` e registrar em `_installed.json` (o Kore recarrega o bundle a cada ~3,5 s).
- **Daemon:** validar o `KoreEngine.exe` em uma porta de teste antes de substituir o binário da instalação; existe backup com `restore.ps1` em `%LOCALAPPDATA%\Kore\backups\`.

## Estrutura do repositório

```
plugins/
  shell-visual/   # card de arquivos + passos no lugar do dump de shell
  lite-mode/      # modo lite para PCs fracos, mantendo a animação de working
```
