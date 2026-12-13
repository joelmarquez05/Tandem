"""TrIA per als participants.

Només consulta la informació pròpia de la persona que ha iniciat la sessió: les seves
jornades, les seves sol·licituds i el contacte de l'equip. No veu cap altre participant
ni l'agenda dels recursos, i no pot canviar res.
"""

from api.routes import Actor, portal
from config import ACTIVE_STUDY, STUDIES
from services import state
from services.auth import CURRENT_USER

from .tools import Toolkit, tool

registry: dict = {}

SYSTEM = """Ets TrIA, l'assistent de Tàndem per a les persones que participen a l'assaig {estudi}. Respon sempre en català, amb frases curtes i paraules planeres, com ho faria una persona de l'equip de coordinació.
Parles amb el participant {pid}. Només pots consultar la seva agenda, les seves sol·licituds i el contacte de l'equip amb les eines. No tens accés a cap altra persona.
Fes servir les eines per obtenir cada data, hora i lloc. No inventis res: si no ho saps, digues-ho i dona el contacte de l'equip.
No donis consells mèdics, no interpretis resultats i no parlis de medicació ni de símptomes. Per a qualsevol dubte de salut, digues que ho consulti amb l'equip i dona el telèfon i l'horari.
No pots canviar ni anul·lar cites. Si la persona vol canviar-ne una, explica que ho pot demanar des de «Les meves visites», amb el botó per demanar un canvi, i que l'equip li confirmarà la nova data. La cita actual es manté fins aleshores.
Avui és {avui}. Usa paràgrafs curts i llistes breus. No facis servir taules ni codis interns, excepte el codi de la visita si ajuda.
No facis servir mai les paraules «demo» ni «demostració» a les respostes."""


def _me():
    user = CURRENT_USER.get()
    if not user or user.get("rol") != "participant" or not user.get("participant_id"):
        raise PermissionError("Aquest assistent és només per a participants.")
    return Actor(rol="participant", nom=user["nom"], participant_id=user["participant_id"])


class ParticipantToolkit(Toolkit):
    registry = registry

    def __init__(self, plans=None):
        super().__init__(None, [])
        me = _me()
        self.actor = me
        data = portal(me.participant_id, me)
        self.data = data
        self.instructions = SYSTEM.format(
            estudi=STUDIES[ACTIVE_STUDY.get()]["nom"],
            pid=me.participant_id,
            avui=state.sim_now()[:10],
        )

    @tool("Les meves visites", registry=registry)
    def les_meves_visites(self):
        """Jornades del participant: dia, hora d'arribada i de sortida, edificis, activitats i si ja han passat o estan confirmades."""
        return {
            "jornades": [
                {
                    "data": j["data"],
                    "visita": j["visita"],
                    "arribada": j["arribada"],
                    "sortida": j["sortida"],
                    "edificis": j["edificis"],
                    "passada": j["passada"],
                    "confirmada": j["confirmada"],
                    "cal_acompanyant": j["acompanyant"],
                    "activitats": [
                        {
                            "nom": a["activitat_nom"],
                            "inici": a["inici"][11:16],
                            "fi": a["fi"][11:16],
                            "servei": a.get("servei"),
                            "edifici": a.get("edifici"),
                        }
                        for a in j["activitats"]
                    ],
                }
                for j in self.data["jornades"]
            ]
        }

    @tool("Les meves sol·licituds", registry=registry)
    def les_meves_sollicituds(self):
        """Canvis de cita que el participant ha demanat i en quin estat són."""
        return {
            "sollicituds": [
                {k: r.get(k) for k in ("id", "tipus", "estat", "motiu", "creada", "resposta")}
                for r in self.data["sollicituds"]
            ]
        }

    @tool("Contacte de l'equip", registry=registry)
    def contacte(self):
        """Telèfon, horari i correu de l'equip de coordinació per a dubtes que l'assistent no pot resoldre."""
        return self.data["contacte"]
