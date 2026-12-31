# SPEC: Sorteio online (cadastro por QR Code)

Caso real de usuário: as pessoas escaneiam um QR Code, fazem o próprio cadastro
e o app recebe os nomes pela API, sem digitação do operador.

## Fluxo

1. No Sorteio (modo Nomes), o operador clica em **Cadastro online**, dá um
   título e abre as inscrições. A API cria a sessão e devolve um código curto.
2. O app mostra o QR Code e o código, e pode projetá-los nas telas.
3. A pessoa escaneia, preenche nome e celular e recebe "Cadastro confirmado".
4. O nome entra sozinho na lista do sorteio atual, em poucos segundos.
5. O operador encerra as inscrições e sorteia como hoje.

## Sessão

- Um sorteio online = uma sessão, com código aleatório de 8 caracteres sem
  letras ambíguas. Só uma sessão ativa por instalação.
- Quem criou recebe uma chave do organizador, guardada só no app. Sem ela
  ninguém lê a lista, encerra ou remove inscritos. O QR leva apenas o código.
- Estados: `aberta`, `fechada` (não aceita inscrição; pode reabrir) e
  `encerrada` (dados apagados).
- Validade de 24 h. O app retoma a sessão se for reaberto antes disso.

## Identificação e duplicidade

**Escolha: celular com DDD, não CPF.** CPF é dado que as pessoas evitam informar
em formulário público e, sem consulta paga, também não prova identidade: há
geradores de CPF válido. O celular é conhecido por todos e ajuda a conferir o
ganhador na hora.

| Proteção | Regra |
|---|---|
| Mesmo celular | Um titular por número em cada sorteio, mais as pessoas que ele incluir (ver abaixo). O número é normalizado (`(71) 9…`, `+55 71 9…` e `719…` são iguais). Garantido por índice único no banco |
| Mesmo aparelho | Um titular por aparelho em cada sorteio. O operador pode desligar, para um aparelho que cadastra várias famílias |
| Nome | Nome e sobrenome obrigatórios. Nomes iguais de pessoas diferentes são aceitos e ganham o final do celular: `José Silva (4321)` |
| Robôs | Campo isca, tempo mínimo de preenchimento e limite de tentativas por sessão |
| Fora do evento | O operador fecha as inscrições quando quiser e remove inscritos; titular removido não volta com o mesmo celular, e pessoa incluída não volta com o mesmo nome |

### Crianças e pessoas sem celular

- Depois de se cadastrar, a pessoa vê **"Incluir outra pessoa"**: informa só o
  nome e sobrenome de quem está com ela (filho, idoso, visitante). Vale também
  se voltar ao QR depois, no mesmo aparelho.
- Cada pessoa incluída é um inscrito completo, com a mesma chance no sorteio.
- Limite de **5 pessoas por celular**, além do titular. O operador pode mudar de
  0 a 10 ao abrir as inscrições.
- O mesmo nome não entra duas vezes pelo mesmo celular (sem diferenciar
  maiúsculas, acentos e espaços).
- O operador vê quem incluiu cada um: `Ana Silva · por José Silva (4321)`. Assim
  nomes inventados aparecem e podem ser removidos.
- Remover o titular pergunta se remove também as pessoas incluídas por ele.
- **Sem ninguém com celular por perto:** o operador digita o nome no app, como
  hoje. O app avisa se já houver inscrito com o mesmo nome.

Não bloquear por IP: no Wi-Fi da igreja todos saem com o mesmo.

**Limite conhecido:** o número não é confirmado por SMS ou WhatsApp (tem custo
por mensagem). Quem inventar um número e trocar de aparelho consegue um segundo
cadastro. Mitigação: conferir o final do celular com o ganhador antes do prêmio.

## Privacidade (LGPD)

- Coletar só nome e celular, com aviso de uso no formulário.
- O celular completo **não é gravado**: a API guarda um código irreversível, para
  comparar, e os 4 últimos dígitos, para conferir o ganhador.
- Tudo é apagado ao encerrar a sessão ou 24 h após a criação.
- Menor de idade: só o nome, incluído pelo responsável. Não se pede idade nem
  documento, e o formulário avisa que o responsável é quem cadastra.
- A projeção mostra o nome; os 4 dígitos só aparecem quando há nomes iguais.

## Página de cadastro

- Servida pela própria API, na mesma origem: funciona em qualquer celular, sem
  instalar nada, e não exige publicar outro projeto.
- Leve, para rede ruim. Idiomas: pt, en e es, conforme o celular.
- Mensagens próprias para: já cadastrado, inscrições fechadas, sorteio encerrado
  e código inválido.

## App desktop

- Os inscritos entram na lista atual por consulta a cada 3 s. Sem internet, o app
  avisa, continua tentando e não perde ninguém.
- Nomes digitados ou importados continuam valendo junto com os online.
- Remover um inscrito da lista também o remove na API. "Resetar tudo" e
  "Limpar lista" avisam e, ao confirmar, encerram também o cadastro online.
- Remoção ou encerramento sem internet fica guardado e segue quando ela voltar.
- Nas TVs do Palco sai o endereço por extenso; o QR Code sai na projeção.
- Inscrição que chega durante a animação vale para o próximo sorteio.

## Fora desta entrega

- Confirmação por SMS/WhatsApp.
- Paridade no web e no apk: o contrato já nasce comum; as telas vêm depois.
- Sorteio de números com cadastro online.

## Aceite

- Dois envios simultâneos do mesmo celular geram um só titular.
- Um responsável inclui dois filhos com um só celular; o mesmo nome repetido e o
  que passar do limite são recusados, mesmo em envios simultâneos.
- Sem a chave do organizador, a lista não é acessível.
- Fechado, o formulário recusa; reaberto, volta a aceitar.
- Fechar e reabrir o app mantém a sessão e não duplica nomes.
- Encerrada ou vencida, não sobra dado pessoal da sessão no banco.
