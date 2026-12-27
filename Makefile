# A thin wrapper so `make` works like `npm`. Every target just calls the npm script, which installs if needed.
.DEFAULT_GOAL := start
.PHONY: start demo verify help

start: ## Run the web app and its four services
	npm start

demo: ## Run the demo on testnet
	npm run demo

verify: ## Run the checks, no network needed
	npm run verify

help: ## Show the available commands
	@echo "make start  - run the web app and its four services"
	@echo "make demo   - run the demo on testnet"
	@echo "make verify - run the checks, no network needed"
