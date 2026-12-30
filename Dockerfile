FROM node:24-slim
WORKDIR /app
COPY . .
ENV NODE_ENV=production
ENV CRM_MODE=demo
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.mjs"]
