# Renders the reviewer's notes from Claude's structured output as a step output. The Markdown is
# encoded as a JSON string to keep the output on one line.
def bullets($none): if length == 0 then $none else map("- " + .) | join("\n") end;

"report=" + ([
  "## Check before merging",
  (.checks | bullets("Nothing stood out.")),
  "## Left out, in case you disagree",
  (.omitted | map("**\(.change)**: \(.reason) (\(.commit))") | bullets("Nothing debatable."))
] | join("\n\n") | @json)
