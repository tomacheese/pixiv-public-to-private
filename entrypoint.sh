#!/bin/sh

while :
do
  node dist/main.js || true

  # wait 10 minutes
  echo "Restarting in 10 minutes..."
  sleep 600
done