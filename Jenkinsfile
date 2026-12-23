pipeline {
  agent any

  environment {
    COMPOSE_DIR = '/Users/bunsan/Desktop/Projects/Ekran/pos-api'
    IMAGE_NAME  = 'pos-api-api'
  }

  stages {
    stage('Typecheck & Test') {
      steps {
        sh '''
          docker build -f - . <<'EOF'
          FROM oven/bun:1.4-alpine
          WORKDIR /app
          COPY package.json bun.lock* ./
          RUN bun install --frozen-lockfile
          COPY . .
          RUN bun run typecheck && bun test
          EOF
        '''
      }
    }

    stage('Build Docker Image') {
      steps {
        sh 'docker build -t ${IMAGE_NAME}:latest .'
      }
    }

    stage('Deploy Local Container') {
      steps {
        sh '''
          docker compose -p pos-api -f "${COMPOSE_DIR}/docker-compose.yml" up -d --no-build --force-recreate api
          docker image prune -f
        '''
      }
    }

    stage('Health Check') {
      steps {
        sh '''
          for i in $(seq 1 15); do
            if curl -fsS http://host.docker.internal:3000/health; then
              echo ""
              echo "pos-api is healthy!"
              exit 0
            fi
            sleep 2
          done
          echo "pos-api failed health check"
          docker logs --tail 50 pos-api
          exit 1
        '''
      }
    }
  }
}
