# Controle de Frota

Reconstrução inicial da interface de controle de frota a partir das capturas de tela e dos requisitos desta conversa. O repositório não contém dados reais da frota.

## Executar

Requer Node.js 18 ou superior. Não há dependências externas.

```sh
npm start
```

Abra `http://localhost:4173`.

## Testes de regressão

```sh
npm test
```

Os testes em `tests/domain.test.js` cobrem classificação de vencimentos por data e quilometragem, placas duplicadas, desvinculação individual de documentos, filtros e somas de despesas, encerramento de ordem com vários serviços e resumo do painel.

## Limites desta primeira reconstrução

- Os registros ficam no armazenamento local do navegador. A sincronização da base compartilhada entre pessoas precisa de um backend e autenticação.
- Anexos ficam no IndexedDB do navegador. O backup JSON atual guarda os metadados dos anexos, não os arquivos binários.
- O cadastro por documento usa leitura OCR no navegador para tentar preencher os campos do veículo. Os dados devem ser conferidos antes de salvar; a consulta oficial por CNPJ não está conectada.
- Não use esta versão para substituir o painel publicado nem para armazenar dados operacionais até configurar e validar a base compartilhada, cópias e permissões.

## Segurança e versionamento

O `.gitignore` exclui dependências, builds, caches, arquivos locais e variáveis de ambiente. Não coloque credenciais, documentos de veículos, dados pessoais ou cópias reais da base no GitHub.
