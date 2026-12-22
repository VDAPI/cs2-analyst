#!/bin/bash
# użycie: aim-run.sh aim-xyz.ts [args]
cd /home/user/cs2-analyst
export NODE_PATH=$PWD/node_modules DATABASE_URL=postgresql://cs2analyst:cs2analyst@localhost:5432/cs2analyst
exec npx tsx --tsconfig tsconfig.json /home/user/audit/skrypty/"$@"
