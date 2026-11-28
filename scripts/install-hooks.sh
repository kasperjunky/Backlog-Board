#!/bin/sh
# Install the repo's git hooks locally (git does not version .git/hooks).
# The pre-push hook runs the leak scan, then the mod tests: those need a
# signed-in claude CLI, which CI does not have, so this is where they run.
cd "$(git rev-parse --show-toplevel)" || exit 2
cat > .git/hooks/pre-push <<'EOF'
#!/bin/sh
root="$(git rev-parse --show-toplevel)"
sh "$root/scripts/leak-scan.sh" || exit 1
if command -v claude >/dev/null 2>&1 && claude plugin test --help >/dev/null 2>&1; then
  (cd "$root" && claude plugin test .) || { echo "pre-push: mod tests failed — push blocked" >&2; exit 1; }
else
  echo "pre-push: 'claude plugin test' is not available here — mod tests skipped" >&2
fi
EOF
chmod +x .git/hooks/pre-push
echo "Installed pre-push hook: leak scan + mod tests."
