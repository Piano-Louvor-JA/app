# Coexistência de instalações e instância única global

## Canais de instalação e user-data separados

| Canal | Caminho típico | user-data |
|---|---|---|
| NSIS (win) | `AppData\Local\Programs` | `%APPDATA%\louvorja-piano` |
| Portable (win) | `Temp` / pasta extraída | junto ao `.exe` |
| Snap | `/snap/louvorja-piano` | `~/snap/louvorja-piano` |
| Flathub | `~/.local/share/flatpak` | `~/.var/app/br.com.pianolouvorja.piano` |
| deb/rpm/pacman | `/usr/...` | `~/.config/louvorja-piano` |

Cada canal tem user-data PRÓPRIO → o `requestSingleInstanceLock` do Electron
(por user-data) NÃO impede 2+ instâncias de canais distintos. Usuário leigo
acaba com 2-3 PIANOs instalados E abertos simultaneamente.

## Mitigações implementadas (PR fix/single-instance-hard)

1. **Lock global por usuário** (`electron/single-instance.mjs`):
   - Linux: socket ABSTRATO `\0louvorja-piano-global` (morre com o processo).
   - win32/darwin: arquivo+PID em `os.tmpdir()`, com roubo de lock órfão.
   - 2ª instância (mesmo ou outro user-data) → foca a 1ª (canal "focus" no
     socket, Linux) e sai com **exit code 23**.
   - Bypass consciente para dev/CI: `PIANO_MULTI_INSTANCE=1`.
2. **Detecção de coexistência** (`electron/install-detect.mjs`): boot
   (empacotado) e `diagnostics` listam snap/flatpak/registro Windows; avisa o
   usuário com botão para abrir o painel de desinstalação
   (`ms-settings:appsfeatures` no Windows).
3. **NSIS**: o instalador JÁ desinstala a versão anterior antes de instalar
   (`build/patch-nsis-templates.mjs` faz patch do `installUtil.nsh` com
   taskkill + ExecWait do desinstalador antigo). `AllowDowngrades` NÃO é
   usado; downgrade manual passa a ser detectado como coexistência.

## Incompatibilidades conhecidas (sem correção possível no app)

- **Snap + Flathub na mesma máquina**: user-data distintos, sandbox distintas.
  O app avisa e bloqueia 2ª instância, mas a coexistência em si só se resolve
  desinstalando um dos dois ( usuário decide; recomendamos Flathub para
  distribuições sem snap, snap para Ubuntu).
- **NSIS + portable (win)**: portable não registra desinstalação no registro →
  detecção por registro não vê; o lock global ainda impede 2 instâncias.

## Testes

- `electron/__tests__/single-instance.test.mjs` — unit (mocks de net/fs) +
  multi-processo REAL no Linux (spawn de 2 processos: 2º sai com 23 e a 1ª
  recebe o foco).
- `electron/__tests__/install-detect.test.mjs` — fixtures de `snap list`,
  `flatpak list` e `reg query`.
