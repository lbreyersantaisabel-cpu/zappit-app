# ⚡ Zappit

App desktop para Windows que cria **rotinas do computador**: fecha os aplicativos que você não quer, mantém os que importam e abre os que faltam — tudo com um clique ou por **comando de voz**.

Ex: a rotina **"Jogos"** fecha tudo, mantém o Discord e a Steam abertos e abre o que estiver fechado.

## ✨ Funcionalidades

- **Rotinas personalizáveis** — nome, ícone, cor e lista de apps para manter/abrir
- **Fechamento inteligente** — detecta apps comuns e da Microsoft Store (UWP)
- **Abertura inteligente** — Discord (Squirrel), apps da Store (WhatsApp, Calculadora) e apps normais
- **Ativação por voz offline** — reconhecimento local com [Vosk](https://alphacephei.com/vosk/), por apelidos configuráveis, tolerante a sotaques
- **Confirmação falada** ao ativar uma rotina
- **Bandeja do sistema** — fecha para o tray e continua ouvindo em segundo plano
- **Inicia com o Windows**
- **Apps protegidos** que nunca são fechados (lista editável)
- **Persistência durável** — rotinas salvas em arquivo, à prova de desligamento

## 🚀 Instalação

Baixe o instalador mais recente na aba [**Releases**](../../releases) e execute o `Zappit Setup x.x.x.exe`.

## 🛠️ Desenvolvimento

Requer [Node.js](https://nodejs.org) (LTS).

```bash
npm install        # instala dependências
npm run dev        # roda em modo desenvolvimento (Vite + Electron)
npm run dist       # gera o instalador Windows em release/
```

**Stack:** Electron + React + Vite. Reconhecimento de voz com `vosk-browser` (modelo em `public/model.tar.gz`).

## 📋 Histórico

Veja o [CHANGELOG.md](CHANGELOG.md) para o que mudou em cada versão.
