# Publicação da Biodonto na Vercel

O projeto foi preparado para usar o Express como Function da Vercel e entregar os arquivos estáticos pelo diretório `public/`.

## 1. Conectar o projeto

- Importe o repositório `gugaothedog/Biodonto-odontologia-integrada-new` na Vercel.
- Mantenha o framework em detecção automática ou selecione Other, se solicitado.
- O comando de build é `npm run build`.
- Não publique a branch principal por engano: use a branch `integracao-melhorias-seo` para validar esta preparação.

## 2. Criar os armazenamentos

No projeto da Vercel:

1. Em Storage / Marketplace, instale **Upstash Redis**. A integração deve disponibilizar `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`.
2. Em Storage, crie um **Vercel Blob Store** com acesso público para as imagens do site. A Vercel disponibiliza `BLOB_READ_WRITE_TOKEN`.

Esses serviços são necessários porque o disco de uma Function não é armazenamento persistente.

## 3. Variáveis de ambiente

Cadastre em Production e Preview:

- `SESSION_SECRET`: chave aleatória exclusiva com pelo menos 32 caracteres.
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `BLOB_READ_WRITE_TOKEN`

Opcional:
- `DEV_ADMIN_PASSWORD`: senha fixa do painel, com pelo menos 10 caracteres. Se não for definida, o primeiro acesso ao painel permite criar a senha. Quando essa variável é usada, a troca de senha é feita atualizando a variável na Vercel.

Nunca coloque os valores reais dessas variáveis no GitHub.

## 4. Primeiro acesso ao painel

Depois de criar os armazenamentos e configurar as variáveis, faça um deploy de Preview. Abra o site e acesse o painel administrativo pelo mecanismo já existente. Se `DEV_ADMIN_PASSWORD` não estiver configurada, crie a senha no primeiro acesso.

## 5. Domínio e indexação

O domínio final ainda precisa ser definido na Vercel. Depois que ele existir, atualize no `index.html` as URLs de canonical, Open Graph e Schema.org, e ajuste `public/robots.txt` e `public/sitemap.xml` para o domínio definitivo. Não use o endereço temporário de Preview como domínio canônico.

## Observações

- O envio de imagens pelo painel está limitado a 3 MB por arquivo para respeitar o limite de payload das Functions com o envio Base64 atual.
- O ambiente local continua usando o servidor e os arquivos locais existentes; a API da Vercel usa Redis e Blob.
- O deploy e a criação dos recursos externos não foram executados por este repositório.
