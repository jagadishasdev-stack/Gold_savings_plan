FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# White-label build-time config (see .env.example)
ARG VITE_API_URL=/api
ARG VITE_STORE_ID=premium-jewellers
ARG VITE_THEME_ID=ivory
ENV VITE_API_URL=$VITE_API_URL VITE_STORE_ID=$VITE_STORE_ID VITE_THEME_ID=$VITE_THEME_ID
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
