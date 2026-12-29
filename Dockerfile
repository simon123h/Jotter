# Stage 1: build the web frontend
FROM node:24-slim AS web
WORKDIR /app
COPY packages ./packages
COPY spec ./spec
COPY apps/web/package.json apps/web/package-lock.json ./apps/web/
RUN npm --prefix apps/web ci
COPY apps/web ./apps/web
ARG VERSION=0.0.0
RUN SETUPTOOLS_SCM_PRETEND_VERSION="${VERSION}" npm --prefix apps/web run build

# Stage 2: minimal Python runtime with git support
FROM python:3.12-slim
ARG VERSION=0.0.0
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    JOTTER_HOST=0.0.0.0 \
    JOTTER_PORT=58271 \
    XDG_CONFIG_HOME=/data/config \
    XDG_DATA_HOME=/data/data

RUN apt-get update \
    && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY pyproject.toml README.md ./
COPY src ./src
COPY --from=web /app/apps/web/dist ./src/jotter/dist
RUN SETUPTOOLS_SCM_PRETEND_VERSION="${VERSION}" pip install --no-cache-dir .

VOLUME ["/data", "/vault"]
EXPOSE 58271

CMD ["jotter", "--no-browser"]
