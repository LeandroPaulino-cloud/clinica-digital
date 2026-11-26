<script lang="ts">
  import { avisar } from "../avisos.svelte";
  import { app } from "../estado.svelte";

  const endereco = location.href;
  async function copiar() {
    try {
      await navigator.clipboard.writeText(endereco);
      avisar("Endereço copiado. Cole na barra de endereço do Edge ou do Chrome.", "sucesso");
    } catch {
      avisar("Não foi possível copiar. Selecione o endereço e copie com Ctrl+C.", "erro");
    }
  }
</script>

<div class="conteudo">
  <h1>Abra a Clínica Digital no Microsoft Edge ou no Google Chrome</h1>
  <p style="font-size: 1.15rem">{app.navegador?.motivo}</p>
  <p>O app precisa gravar as planilhas numa pasta do computador, e só o Edge e o Chrome permitem isso com segurança.
    O Edge já vem instalado no Windows.</p>
  <div class="cartao coluna">
    <p style="margin: 0">Endereço do app:</p>
    <p style="font-size: 1.2rem; font-weight: 700; word-break: break-all; margin: 0">{endereco}</p>
    <div><button type="button" class="botao" onclick={copiar}>Copiar endereço</button></div>
  </div>
</div>
