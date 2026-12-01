# Publicação da Biodonto na Vercel

O frontend é compilado pelo Vite e copiado para `public/`. A API administrativa é servida pelo Express.

## 1. Conectar o projeto

- Repositório: `gugaothedog/Biodonto-odontologia-integrada-new`.
- Use a branch `main` como produção depois que as alterações de integração forem incorporadas.
- O arquivo `vercel.json` define o Framework Preset como `express`.
- O comando de build é `npm run build`.

## 2. Criar os armazenamentos

No projeto da Vercel:

1. Instale **Upstash Redis** pelo Marketplace. A integração deve disponibilizar `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`.
2. Crie um **Vercel Blob Store** para habilitar upload de imagens. A integração disponibiliza `BLOB_READ_WRITE_TOKEN`.

Redis é necessário para guardar a senha escolhida e as configurações do site entre implantações. Blob é necessário para upload de imagens.

## 3. Variáveis de ambiente

Configure em Production (e Preview, caso use previews):

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `SESSION_SECRET`: chave aleatória exclusiva com pelo menos 32 caracteres.
- `BLOB_READ_WRITE_TOKEN`: necessário para upload de imagens.

Não configure `DEV_ADMIN_PASSWORD` na Vercel: em produção, a senha será escolhida no primeiro acesso e seu hash será armazenado no Redis. Nunca coloque valores secretos no GitHub.

## 4. Primeiro acesso ao painel

Depois de configurar Redis e `SESSION_SECRET`, faça o deploy. Na primeira abertura do painel aparecerá **“Escolha sua senha”**. Crie uma senha com pelo menos 8 caracteres. O painel fará o login automaticamente e, nas próximas visitas, pedirá essa senha.

## 5. Domínio e indexação

Depois de definir o domínio final, atualize no `index.html` as URLs de canonical, Open Graph e Schema.org, e ajuste `public/robots.txt` e `public/sitemap.xml` para o domínio definitivo. Não use o endereço temporário de Preview como domínio canônico.

## Observações

- O envio de imagens está limitado a 3 MB por arquivo.
- O armazenamento permanente é feito por Redis e Vercel Blob, não pelo disco temporário da Function.
