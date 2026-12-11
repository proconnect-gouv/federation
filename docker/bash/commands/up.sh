#!/usr/bin/env bash

DOCKER_COMPOSE="docker compose"

_up() {
  _ssl_generate

  # get asked services
  local services=${@}

  # docker compose up services
  echo " * Docker compose up services: ${services}"
  cd ${WORKING_DIR}
  $DOCKER_COMPOSE up --build -d $services

  # Find which containers are running and run their hooks
  echo " * Running hooks for started containers"
  local started_services=$($DOCKER_COMPOSE ps --format '{{.Service}}')
  for app in ${started_services}; do
    case $app in
    *"lemon-ldap"*)
      echo "Restore LemonLDAP configuration"
      cd ${WORKING_DIR}
      ${DOCKER_COMPOSE} exec identity-provider-llng bash /scripts/init.sh
      echo "Loaded !"
      ;;
    *"pg-admin")
      echo "  Fixtures for admin app..."
      cd ${WORKING_DIR}
      ${DOCKER_COMPOSE} exec ${NO_TTY} -e TS_NODE_TRANSPILE_ONLY=true "admin" npm run typeorm -- schema:drop
      ${DOCKER_COMPOSE} exec ${NO_TTY} -e TS_NODE_TRANSPILE_ONLY=true "admin" npm run migrations:run
      ${DOCKER_COMPOSE} exec ${NO_TTY} -e TS_NODE_TRANSPILE_ONLY=true "admin" npm run fixtures:load
      ${DOCKER_COMPOSE} run --rm --no-deps ${NO_TTY} core npm run seed


      (cd ${FEDERATION_DIR}/admin/cypress/support/ && docker exec pc-pg-"admin"-1 bash -c "$(cat create-db-backup.sh)")
      ;;
    *)
      ;;
    esac
  done
}
