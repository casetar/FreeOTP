FROM node:22-alpine
WORKDIR /app
COPY website-chat/hosted.mjs website-chat/onboarding.mjs website-chat/relay.mjs website-chat/attachments.mjs ./
COPY website-chat/manage.html website-chat/manage.js website-chat/embed.js website-chat/widget.js ./
RUN mkdir -p /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3000 LUCY_CHAT_DATA_DIR=/data
EXPOSE 3000
VOLUME ["/data"]
CMD ["node", "hosted.mjs"]
