// ==========================================
// 1. ESTADO GLOBAL E SELETOR DE SGBD (POSTGRESQL vs MONGODB)
// ==========================================
let sgbdAtual = "pg"; // "pg" (PostgreSQL RDS) | "mongo" (MongoDB EC2)
let BANCO_ALUNOS = [];
let JOGOS_UNIVERSITARIOS = [];
let inscricoes = [];

function apiBase() {
  return `/api/${sgbdAtual}`;
}

function criarBarraSeletorSGBD() {
  if (document.getElementById("barra-sgbd")) return;
  const barra = document.createElement("div");
  barra.id = "barra-sgbd";
  barra.style.cssText =
    "background:#0f172a;color:#f8fafc;padding:0.6rem 1.2rem;display:flex;justify-content:space-between;align-items:center;font-size:0.9rem;";
  barra.innerHTML = `
    <div>
      <strong>Persistência Ativa (AWS):</strong>
      <span id="badge-sgbd" style="margin-left:0.5rem;padding:0.2rem 0.6rem;border-radius:4px;background:#2563eb;font-weight:600;">
        PostgreSQL (RDS)
      </span>
    </div>
    <div>
      <label for="select-sgbd" style="margin-right:0.5rem;">Alternar Banco:</label>
      <select id="select-sgbd" style="padding:0.25rem 0.5rem;border-radius:4px;border:none;font-weight:600;">
        <option value="pg">Parte 1 — PostgreSQL (AWS RDS)</option>
        <option value="mongo">Parte 2 — MongoDB (AWS EC2)</option>
      </select>
    </div>
  `;
  document.body.prepend(barra);

  document.getElementById("select-sgbd").addEventListener("change", async (e) => {
    sgbdAtual = e.target.value;
    const badge = document.getElementById("badge-sgbd");
    if (sgbdAtual === "pg") {
      badge.textContent = "PostgreSQL (RDS)";
      badge.style.background = "#2563eb";
    } else {
      badge.textContent = "MongoDB (EC2)";
      badge.style.background = "#059669";
    }
    await carregarDadosDoBanco();
  });
}

async function carregarDadosDoBanco() {
  try {
    const [resAlunos, resJogos, resInscricoes] = await Promise.all([
      fetch(`${apiBase()}/alunos`),
      fetch(`${apiBase()}/jogos`),
      fetch(`${apiBase()}/inscricoes`)
    ]);

    const alunosRaw = await resAlunos.json();
    BANCO_ALUNOS = alunosRaw.map(a => ({
      ...a,
      atestadoValido: a.atestadoValido !== undefined ? a.atestadoValido : a.atestado_valido
    }));
    JOGOS_UNIVERSITARIOS = await resJogos.json();
    inscricoes = await resInscricoes.json();

    renderAlunos();
    renderJogos();
    renderInscricoes();
  } catch (err) {
    console.error("Erro ao carregar dados do banco:", err);
    alert("Falha ao comunicar com o servidor Node.js. Verifique se 'node server.js' está rodando.");
  }
}

function atualizarContadorInscricoes() {
  const el = document.getElementById("count-inscricoes");
  if (el) el.textContent = inscricoes.length;
}

// ==========================================
// 2. NAVEGAÇÃO DE ABAS
// ==========================================
function trocarAba(abaId) {
  document.querySelectorAll(".tab-btn").forEach(btn => btn.classList.remove("active"));
  document.querySelectorAll(".tab-content").forEach(content => content.classList.remove("active"));

  const targetTab = document.getElementById(`aba-${abaId}`);
  if (targetTab) targetTab.classList.add("active");

  const indexMap = { alunos: 0, jogos: 1, inscricoes: 2 };
  const buttons = document.querySelectorAll(".tab-btn");
  if (buttons[indexMap[abaId]]) {
    buttons[indexMap[abaId]].classList.add("active");
  }
}

// ==========================================
// 3. RENDERIZAÇÃO: CONSULTA DE ALUNOS
// ==========================================
function renderAlunos(lista = BANCO_ALUNOS) {
  const grid = document.getElementById("grid-alunos");
  grid.innerHTML = "";

  if (lista.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: #64748b; background: #fff; border-radius: 8px;">
        Nenhum aluno encontrado com os filtros selecionados.
      </div>
    `;
    return;
  }

  lista.forEach(aluno => {
    const isRegular = aluno.status === "regular";
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div>
        <div class="card-header">
          <div>
            <div class="card-title">${aluno.nome}</div>
            <div class="card-subtitle">Matrícula: ${aluno.matricula}</div>
          </div>
          <span class="badge ${isRegular ? 'badge-success' : 'badge-danger'}">
            ${aluno.status}
          </span>
        </div>
        <div class="card-body">
          <p><strong>Curso:</strong> ${aluno.curso} (${aluno.semestre}º Semestre)</p>
          <p><strong>E-mail:</strong> ${aluno.email}</p>
          <p><strong>Atestado Médico:</strong> ${aluno.atestadoValido ? '✅ Válido' : '⚠️ Pendente/Vencido'}</p>
        </div>
      </div>
      <div>
        <button 
          class="btn btn-primary" 
          style="width: 100%;"
          onclick="abrirTelaInscricao('${aluno.id}')"
          ${!isRegular ? 'disabled title="Alunos com matrícula trancada não podem ser inscritos"' : ''}
        >
           Inscrever em Jogos
        </button>
      </div>
    `;
    grid.appendChild(card);
  });
}

function filtrarAlunos() {
  const termo = document.getElementById("busca-aluno").value.toLowerCase().trim();
  const curso = document.getElementById("filtro-curso").value;
  const status = document.getElementById("filtro-status").value;

  const filtrados = BANCO_ALUNOS.filter(aluno => {
    const matchTermo = !termo || 
      aluno.nome.toLowerCase().includes(termo) ||
      aluno.matricula.includes(termo) ||
      aluno.cpf.includes(termo);

    const matchCurso = !curso || aluno.curso === curso;
    const matchStatus = !status || aluno.status === status;

    return matchTermo && matchCurso && matchStatus;
  });

  renderAlunos(filtrados);
}

// ==========================================
// 4. RENDERIZAÇÃO: JOGOS & MODALIDADES
// ==========================================
function renderJogos() {
  const grid = document.getElementById("grid-jogos");
  grid.innerHTML = "";

  JOGOS_UNIVERSITARIOS.forEach(jogo => {
    const isAberto = jogo.status === "aberto";
    const card = document.createElement("div");
    card.className = "card";

    let modalidadesHtml = jogo.modalidades.map(m => {
      const lotado = m.vagasOcupadas >= m.vagasTotais;
      return `
        <div class="modalidade-tag">
          <span>${m.nome}</span>
          <span style="font-weight: 600; color: ${lotado ? '#ef4444' : '#10b981'};">
            ${m.vagasOcupadas}/${m.vagasTotais} vagas ${lotado ? '(Lotado)' : ''}
          </span>
        </div>
      `;
    }).join("");

    card.innerHTML = `
      <div>
        <div class="card-header">
          <div>
            <div class="card-title">${jogo.nome}</div>
            <div class="card-subtitle">${jogo.sigla} • ${jogo.periodo}</div>
          </div>
          <span class="badge ${isAberto ? 'badge-success' : 'badge-warning'}">
            ${isAberto ? 'Inscrições Abertas' : 'Encerrado'}
          </span>
        </div>
        <div class="card-body">
          <p><strong>Local:</strong> ${jogo.local}</p>
          <p style="margin-top: 0.6rem; font-weight: 600;">Modalidades e Vagas:</p>
          ${modalidadesHtml}
        </div>
      </div>
      <div>
        <button 
          class="btn btn-primary" 
          style="width: 100%; margin-top: 0.5rem;"
          onclick="abrirTelaInscricao(null, '${jogo.id}')"
          ${!isAberto ? 'disabled' : ''}
        >
          Inscrever Aluno Neste Torneio
        </button>
      </div>
    `;
    grid.appendChild(card);
  });
}

// ==========================================
// 5. RENDERIZAÇÃO: TABELA DE INSCRIÇÕES (READ, UPDATE, DELETE)
// ==========================================
function renderInscricoes() {
  const tbody = document.getElementById("tabela-inscricoes");
  tbody.innerHTML = "";

  if (inscricoes.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; color: #64748b; padding: 2rem;">
          Nenhuma inscrição realizada até o momento.
        </td>
      </tr>
    `;
    atualizarContadorInscricoes();
    return;
  }

  inscricoes.forEach(ins => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${ins.data}</td>
      <td><strong>${ins.alunoNome}</strong></td>
      <td style="font-family: monospace;">${ins.alunoMatricula}</td>
      <td>${ins.alunoCurso}</td>
      <td>${ins.jogoNome}</td>
      <td><strong>${ins.modalidadeNome}</strong> ${ins.obs ? `<br><small style="color:#64748b;">(${ins.obs})</small>` : ''}</td>
      <td><span class="badge badge-success">${ins.status}</span></td>
      <td style="display:flex;gap:0.4rem;">
        <button class="btn" style="padding:0.3rem 0.6rem;font-size:0.8rem;" onclick="editarObservacaoInscricao('${ins.id}', '${(ins.obs || '').replace(/'/g, "\\'")}')">
          Editar Obs
        </button>
        <button class="btn btn-danger-sm" onclick="cancelarInscricao('${ins.id}')">
          Cancelar
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  atualizarContadorInscricoes();
}

async function editarObservacaoInscricao(id, obsAtual) {
  const novaObs = prompt("Atualizar observação da inscrição:", obsAtual);
  if (novaObs === null) return;

  try {
    const res = await fetch(`${apiBase()}/inscricoes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ obs: novaObs.trim() })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.erro || "Erro ao atualizar inscrição.");
    await carregarDadosDoBanco();
  } catch (err) {
    alert(err.message);
  }
}

async function cancelarInscricao(id) {
  const item = inscricoes.find(i => i.id === id);
  if (!item) return;

  if (!confirm(`Deseja realmente cancelar a inscrição de ${item.alunoNome} em ${item.modalidadeNome}?`)) {
    return;
  }

  try {
    const res = await fetch(`${apiBase()}/inscricoes/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.erro || "Erro ao cancelar inscrição.");
    await carregarDadosDoBanco();
  } catch (err) {
    alert(err.message);
  }
}

// ==========================================
// 6. MODAL & FLUXO DE INSCRIÇÃO (CREATE)
// ==========================================
function abrirTelaInscricao(alunoIdPreSelecionado = null, jogoIdPreSelecionado = null) {
  const modal = document.getElementById("modal-inscricao");
  const alerta = document.getElementById("modal-alerta");
  alerta.className = "alert hidden";
  alerta.textContent = "";

  const selectAluno = document.getElementById("select-aluno");
  selectAluno.innerHTML = `<option value="">-- Escolha um estudante --</option>`;
  BANCO_ALUNOS.forEach(a => {
    const opt = document.createElement("option");
    opt.value = a.id;
    opt.textContent = `${a.nome} (${a.matricula}) - ${a.curso} [${a.status}]`;
    selectAluno.appendChild(opt);
  });

  const selectJogo = document.getElementById("select-jogo");
  selectJogo.innerHTML = `<option value="">-- Escolha a competição --</option>`;
  JOGOS_UNIVERSITARIOS.filter(j => j.status === "aberto").forEach(j => {
    const opt = document.createElement("option");
    opt.value = j.id;
    opt.textContent = `${j.nome} (${j.sigla})`;
    selectJogo.appendChild(opt);
  });

  if (alunoIdPreSelecionado) selectAluno.value = alunoIdPreSelecionado;
  if (jogoIdPreSelecionado) selectJogo.value = jogoIdPreSelecionado;

  aoMudarAlunoSelecionado();
  aoMudarJogo();

  modal.classList.remove("hidden");
}

function fecharModalInscricao() {
  document.getElementById("modal-inscricao").classList.add("hidden");
  document.getElementById("form-inscricao").reset();
}

function aoMudarAlunoSelecionado() {
  const alunoId = document.getElementById("select-aluno").value;
  const hint = document.getElementById("info-aluno-status");
  const aluno = BANCO_ALUNOS.find(a => a.id === alunoId);

  if (!aluno) {
    hint.textContent = "";
    return;
  }

  if (aluno.status !== "regular") {
    hint.innerHTML = `<span style="color: #ef4444;">⚠️ Aluno com matrícula trancada! Não apto para competir.</span>`;
  } else if (!aluno.atestadoValido) {
    hint.innerHTML = `<span style="color: #f59e0b;">⚠️ Atenção: Atestado médico ausente/vencido. Apresentar até a data do jogo.</span>`;
  } else {
    hint.innerHTML = `<span style="color: #10b981;">✅ Aluno regular com atestado válido.</span>`;
  }
}

function aoMudarJogo() {
  const jogoId = document.getElementById("select-jogo").value;
  const selectMod = document.getElementById("select-modalidade");
  selectMod.innerHTML = `<option value="">-- Selecione uma modalidade --</option>`;

  const jogo = JOGOS_UNIVERSITARIOS.find(j => j.id === jogoId);
  if (!jogo) return;

  jogo.modalidades.forEach(m => {
    const lotado = m.vagasOcupadas >= m.vagasTotais;
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = `${m.nome} (${m.vagasOcupadas}/${m.vagasTotais} vagas) ${lotado ? '[LOTADO]' : ''}`;
    if (lotado) opt.disabled = true;
    selectMod.appendChild(opt);
  });
}

async function salvarInscricao(event) {
  event.preventDefault();

  const alunoId = document.getElementById("select-aluno").value;
  const jogoId = document.getElementById("select-jogo").value;
  const modalidadeId = document.getElementById("select-modalidade").value;
  const obs = document.getElementById("input-obs").value;

  if (!alunoId || !jogoId || !modalidadeId) {
    mostrarErroModal("Preencha todos os campos obrigatórios.");
    return;
  }

  try {
    const res = await fetch(`${apiBase()}/inscricoes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alunoId, jogoId, modalidadeId, obs })
    });
    const data = await res.json();
    if (!res.ok) {
      mostrarErroModal(data.erro || "Não foi possível concluir a inscrição.");
      return;
    }

    await carregarDadosDoBanco();
    fecharModalInscricao();
    trocarAba("inscricoes");
  } catch (err) {
    mostrarErroModal("Erro de rede ao comunicar com o servidor.");
  }
}

function mostrarErroModal(msg) {
  const alerta = document.getElementById("modal-alerta");
  alerta.className = "alert alert-danger";
  alerta.textContent = msg;
}

// ==========================================
// 7. INICIALIZAÇÃO DA APLICAÇÃO
// ==========================================
document.addEventListener("DOMContentLoaded", async () => {
  criarBarraSeletorSGBD();
  await carregarDadosDoBanco();
});