# Kore Enhanced

Versão aprimorada do [Kore](https://github.com/RyanNXZ9/Kore) (desktop OpenCode fork): correções de bugs, subagentes estáveis, visual de shell mais limpo e um modo lite para PCs fracos.

Este repositório guarda a árvore do projeto (sem `dist`, `node_modules` e caches) e os plugins de UI que implementam parte das melhorias.

## O que mudou

### 1. Subagentes sem erro
- **Causa raiz:** o pool de modelos gratuitos `hy4`/`deepseek` esgotava e todo subagente morria com `Free usage limit reached`.
- **Correção:** `general`, `explore`, `plan` e `analisador` passaram a usar `opencode/subq-savant-1.4-free` (validado, inclusive executando ferramentas).
- **Robustez:** adicionado `experimental.fallback.models` (`subq-savant` → `deepseek-v4.1-flash-free#max`) e `experimental.subagent_depth: 2`.
- **Resultado:** 20 subagentes em paralelo rodaram e entregaram seus mapeamentos.

### 2. Plugins quebrados corrigidos
`cursor-gateway` e `session-continuity` usavam a API antiga de plugins (`import { tool } from "@opencode/plugin"`) e nem carregavam:
- Migrados para `Plugin.define({ id, setup })` + `ctx.tool.transform(...)`.
- Shim de compatibilidade converte os schemas legados em JSON Schema.
- Corrigidas funções ausentes em `core.mjs` (`resolveConfigPath`, `readJsonSafe`) e import de `node:fs`.
- **Validado ao vivo:** as 13 ferramentas voltaram ao runtime; `continuity_status` e `cursor_status` respondem `{"ok": true}`.

### 3. Shell visual: arquivos + passos (plugin `shell-visual`)
Em vez do dump massivo de shell, a saída vira um card com:
- chips dos arquivos criados/alterados (criado, alterado, visto);
- cada passo do comando explicado (o que faz e por quê);
- a saída bruta completa continua disponível num toggle.

### 4. Modo lite (plugin `lite-mode`)
Para PCs fracos, sem perder a animação de "trabalhando":
- desliga `backdrop-filter`, blurs decorativos, transições de blur e animações infinitas de paint;
- mantém o shimmer do indicador de trabalho (transform/opacity);
- botão flutuante ⚡ para ligar/desligar, estado persistido no navegador.

### 5. Correções no daemon
- `/kore.js` escrevia resposta dupla (200 sem `return`, seguida de 404).
- Descoberta de modelos free rodava síncrona no caminho da request (27 s a frio): agora em thread própria, com backoff exponencial, timeout de 60 s e cache sem envenenamento.
- `lite_mode` integrado ao `DEFAULT_SETTINGS`, com switch na aba Configurações do painel.

### 6. Testes
- Suíte Python (pytest) em `tests/common`, `tests/windows` e `tests/linux`.
- 3 testes desatualizados corrigidos para o contrato atual.
- 1 caso documentado como obsoleto (request de plano vazio: 106 s → 503 por retries esgotados com upstream inalcançável).

## Instalar

Pré-requisitos:
- Windows 10/11 x64.
- O **Kore Desktop** instalado (instalador oficial) em `%LOCALAPPDATA%\Programs\Kore`.
- Python 3.12 (para o daemon/testes), Node 20+ e Bun 1.4.5 (para o build do monorepo).

## Aplicar

### Plugins de UI (efeito imediato, reversível)
1. Copie as pastas de `plugins/` para `%LOCALAPPDATA%\Kore\plugins\`.
2. Registre cada uma em `%LOCALAPPDATA%\Kore\plugins\_installed.json` (ou use a aba Plugins do painel Kore).
3. O Kore recarrega o bundle de plugins a cada ~3,5 s - não precisa reiniciar.

### Daemon (`dist\KoreEngine.exe`)
1. Valide o binário em uma porta de teste antes de qualquer troca.
2. Feche o Kore Desktop (o `app.asar` fica bloqueado com ele aberto).
3. Substitua o binário implantado (`%LOCALAPPDATA%\Programs\Kore\resources\kore\Kore.exe` e `%LOCALAPPDATA%\Kore\Kore.exe`, hoje SHA-256 `CB20B055...34EF`) pelo `dist\KoreEngine.exe` validado, conferindo `Get-FileHash -Algorithm SHA256` antes e depois. Rollback: `%LOCALAPPDATA%\Kore\backups\<timestamp>\restore.ps1`.

### Configuração de subagentes
Em `~/.config/opencode/opencode.json`, mantenha os subagentes em um modelo com cota e a cadeia de fallback:
```json
"experimental": {
  "fallback": { "models": ["opencode/subq-savant-1.4-free", "opencode/deepseek-v4.1-flash-free#max"] },
  "subagent_depth": 2
}
```

### Rebuild completo (opcional)
```powershell
# na raiz do projeto
powershell -NoProfile -ExecutionPolicy Bypass -File .\build_kore.ps1
```
Requer `bun install` no monorepo, `assets\usque.exe`, `assets\aether.exe` e `Opencode\opencode-dev\packages\desktop\resources\workflows\engine.zip`.

## Usar

- **Shell visual:** rode qualquer comando de shell no chat - o card de arquivos/passos aparece automaticamente; clique em "ver saída completa" para o dump bruto.
- **Modo lite:** clique no botão ⚡ no canto inferior direito. Fica salvo entre sessões. Use em PCs fracos: a UI fica mais leve e a animação de trabalho continua.
- **Subagentes:** peça tarefas paralelas normalmente (ex.: "suba 20 subagents"). Com o fallback configurado, uma cota esgotada troca de modelo em vez de abortar.
- **Plugins extras:** `continuity_status`, `continuity_plan`, `continuity_compact`, `continuity_handoff`, `continuity_rotate_ip`, `continuity_warp_status`, `continuity_record_outcome`, `continuity_configure` e as ferramentas `cursor_*` ficam disponíveis como ferramentas.

## Observações sobre este repositório

- `dist/`, `node_modules/`, `build/`, caches, `__pycache__` e logs não são versionados (podem existir no diretório local após build/instalação).
- `engine.zip` (353 MB, acima do limite de 100 MB por arquivo do GitHub) não é versionado - copie de uma instalação do Kore para `Opencode\opencode-dev\packages\desktop\resources\workflows\` antes de rebuildar o desktop.
- `README-UPSTREAM.md` é o README original do projeto Kore.

## Estrutura

```
src/                      # daemon/shim Python do Kore
Opencode/opencode-dev/    # monorepo TypeScript (app, session-ui, core, cli, desktop...)
kore_shim/                # shim Electron
plugins/                  # plugins de UI (shell-visual, lite-mode)
scripts/                  # build/release
tests/                    # suíte Python
```
