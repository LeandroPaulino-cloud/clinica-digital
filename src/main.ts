import { mount } from "svelte";
import App from "./App.svelte";
import "./estilos/tema.css";

const alvo = document.getElementById("app");
if (!alvo) throw new Error("Elemento #app não encontrado");

export default mount(App, { target: alvo });
