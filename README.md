# Baton

![The Baton layout in Herdr: the projects, the orchestrator of one, and its threads with their pull requests](preview.png)

A Claude Code Projects-style interface for [Herdr](https://herdr.dev):
projects, an orchestrator and threads, with code review. Baton is not
affiliated with Anthropic.

```sh
git clone https://github.com/romaingrx/baton.git && cd baton
./update.sh
herdr-app do layout.switch '{"name":"projects"}'
```

[docs/guide.md](docs/guide.md) says what Baton needs and how to use it.
[DESIGN.md](DESIGN.md) says how it is built. The license is [MIT](LICENSE).
