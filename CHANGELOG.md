# Histórico de mudanças

Todas as mudanças relevantes do Zappit são documentadas aqui.

## [1.0.0] — 2026-06-29

Primeira versão do Zappit. 🎉

### Funcionalidades
- Rotinas personalizáveis (nome, ícone, cor) que fecham apps indesejados e mantêm/abrem os escolhidos
- Fechamento inteligente, incluindo apps da Microsoft Store (UWP, ex: Calculadora)
- Abertura inteligente de apps:
  - Discord e similares (instaladores Squirrel) via `Update.exe`
  - Apps da Store (WhatsApp, Calculadora) via AUMID (`shell:AppsFolder`)
  - Apps normais via execução direta
- Ativação por voz **offline** (Vosk), respondendo a **apelidos** configuráveis, com gramática restrita e correspondência aproximada para tolerar sotaques
- Confirmação falada ao ativar uma rotina
- Bandeja do sistema — fechar a janela minimiza para o tray e o app continua ouvindo
- Iniciar com o Windows
- Lista editável de apps protegidos (nunca fechados), com busca
- Opção de fechar janelas do Explorador de Arquivos sem derrubar a área de trabalho
- Persistência durável das rotinas em arquivo (`%APPDATA%\Zappit\zappit-data.json`), à prova de desligamento abrupto do PC
