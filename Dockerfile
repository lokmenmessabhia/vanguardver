# R2 Pédagogie — image unique : build Vite puis API Express qui sert aussi dist/.
# Supabase (base, auth, storage) reste hébergé : aucune base locale dans le conteneur.

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Les variables VITE_* sont figées dans le bundle au moment du build (clé publique uniquement).
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
# NODE_ENV n'est pas forcé : le garde-fou de server/seed.ts reste piloté par .env.
ENV PORT=4000
# tsx exécute le serveur TypeScript : on garde les dépendances de build.
# Fichiers en lecture seule pour l'utilisateur node, sauf server/ (clés VAPID générées au besoin).
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json package-lock.json tsconfig.json ./
COPY --chown=node:node server ./server
COPY shared ./shared
COPY supabase ./supabase
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health >/dev/null 2>&1 || exit 1
CMD ["npx", "tsx", "server/index.ts"]
