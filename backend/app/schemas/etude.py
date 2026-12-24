"""Schémas du Carnet N3 : fiches, révisions et quiz."""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

TypeQuestion = Literal["qcm", "vrai_faux", "reponse_courte"]
Origine = Literal["eleve", "ia"]


def _nettoyer(valeur: str) -> str:
    valeur = valeur.strip()
    if not valeur:
        raise ValueError("Ce champ est obligatoire.")
    return valeur


class FicheContenu(BaseModel):
    model_config = ConfigDict(extra="forbid")

    recto: str = Field(max_length=1000)
    verso: str = Field(max_length=2000)

    _recto = field_validator("recto")(_nettoyer)
    _verso = field_validator("verso")(_nettoyer)


class FicheCreate(FicheContenu):
    passage_id: UUID | None = None


class FicheUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    recto: str | None = Field(default=None, max_length=1000)
    verso: str | None = Field(default=None, max_length=2000)

    @field_validator("recto", "verso")
    @classmethod
    def _texte(cls, valeur: str | None) -> str | None:
        return None if valeur is None else _nettoyer(valeur)


class FicheRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    carnet_id: UUID
    recto: str
    verso: str
    passage_id: UUID | None = None
    boite: int = 1
    prochaine_revision: date
    nb_revisions: int = 0
    nb_reussites: int = 0
    origine: Origine = "eleve"
    created_at: datetime | None = None


class FicheAReviserRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    carnet_id: UUID
    carnet_titre: str
    recto: str
    verso: str
    passage_id: UUID | None = None
    boite: int
    prochaine_revision: date


class RevisionsDuJourRead(BaseModel):
    nombre: int
    fiches: list[FicheAReviserRead]


class RevisionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    resultat: Literal["su", "rate"]


class RevisionRead(BaseModel):
    boite: int
    prochaine_revision: date


class QuestionContenu(BaseModel):
    """QCM : 2 à 6 choix, une bonne réponse parmi eux. Vrai/faux : la bonne
    réponse est « vrai » ou « faux ». Réponse courte : 1 à 10 réponses
    acceptées, comparées sans tenir compte des majuscules ni des accents."""

    model_config = ConfigDict(extra="forbid")

    type: TypeQuestion
    enonce: str = Field(max_length=1000)
    choix: list[str] = Field(default_factory=list, max_length=6)
    reponses_acceptees: list[str] = Field(min_length=1, max_length=10)
    explication: str | None = Field(default=None, max_length=2000)

    _enonce = field_validator("enonce")(_nettoyer)

    @field_validator("choix", "reponses_acceptees")
    @classmethod
    def _elements(cls, valeurs: list[str]) -> list[str]:
        propres = [v.strip() for v in valeurs]
        if any(not v or len(v) > 300 for v in propres):
            raise ValueError("Chaque élément doit faire entre 1 et 300 caractères.")
        return propres

    @field_validator("explication")
    @classmethod
    def _explication(cls, valeur: str | None) -> str | None:
        return (valeur or "").strip() or None

    @model_validator(mode="after")
    def _forme(self) -> "QuestionContenu":
        if self.type == "qcm":
            if not 2 <= len(self.choix) <= 6:
                raise ValueError("Un QCM a entre 2 et 6 choix.")
            if len({c.casefold() for c in self.choix}) != len(self.choix):
                raise ValueError("Les choix d'un QCM doivent être différents.")
            if len(self.reponses_acceptees) != 1 or self.reponses_acceptees[0] not in self.choix:
                raise ValueError("La bonne réponse d'un QCM doit être l'un des choix.")
        elif self.type == "vrai_faux":
            reponse = [r.casefold() for r in self.reponses_acceptees]
            if self.choix or reponse not in (["vrai"], ["faux"]):
                raise ValueError("La réponse d'un vrai/faux est « vrai » ou « faux ».")
            self.reponses_acceptees = reponse
        elif self.choix:
            raise ValueError("Une question à réponse courte n'a pas de choix.")
        return self


class QuestionCreate(QuestionContenu):
    passage_id: UUID | None = None


class QuestionRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    carnet_id: UUID
    type: TypeQuestion
    enonce: str
    choix: list[str] = Field(default_factory=list)
    reponses_acceptees: list[str]
    explication: str | None = None
    passage_id: UUID | None = None
    origine: Origine = "eleve"


class QuestionQuizRead(BaseModel):
    """Question telle que posée pendant le quiz : sans les réponses."""

    model_config = ConfigDict(extra="ignore")

    id: UUID
    type: TypeQuestion
    enonce: str
    choix: list[str] = Field(default_factory=list)


class ReponseQuiz(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    reponse: str = Field(max_length=300)


class CopieQuiz(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reponses: list[ReponseQuiz] = Field(min_length=1, max_length=300)


class CorrectionQuestion(BaseModel):
    question_id: UUID
    correcte: bool
    reponse_donnee: str
    reponse_attendue: str
    explication: str | None = None
    passage_id: UUID | None = None


class ResultatQuizRead(BaseModel):
    nb_questions: int
    nb_correctes: int
    corrections: list[CorrectionQuestion]
    # Questions ratées transformées en fiches à réviser (sans doublon).
    fiches_creees: int = 0


class PointFaibleRead(BaseModel):
    """Fiche souvent ratée, avec le passage à relire s'il est connu."""

    fiche_id: UUID
    recto: str
    nb_revisions: int
    nb_echecs: int
    passage_id: UUID | None = None
    source_id: UUID | None = None
    source_titre: str | None = None


class TentativeRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    nb_questions: int
    nb_correctes: int
    created_at: datetime | None = None


class GenerationRead(BaseModel):
    """Résultat d'une génération IA depuis une source."""

    nb_fiches: int
    nb_questions: int
    generations_restantes: int


class PointGuide(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    texte: str = Field(min_length=1, max_length=500)
    passage_id: UUID | None = None


class TermeGuide(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    terme: str = Field(min_length=1, max_length=120)
    definition: str = Field(min_length=1, max_length=500)
    passage_id: UUID | None = None


class GuideContenu(BaseModel):
    """L'essentiel d'une source, tel qu'enregistré dans ``carnet_guide`` (0054)."""

    model_config = ConfigDict(str_strip_whitespace=True)

    resume: str = Field(min_length=1, max_length=2000)
    points: list[PointGuide]
    termes: list[TermeGuide]
    questions: list[str]
    partiel: bool = False


class GuideRead(GuideContenu):
    source_id: UUID


class NotionCarte(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    # Assez long pour des formules en LaTeX.
    titre: str = Field(min_length=1, max_length=200)
    explication: str = Field(min_length=1, max_length=800)
    # LaTeX sans délimiteurs, dessiné en grand sous le titre ; absent des cartes sans formule.
    formule: str | None = Field(default=None, max_length=300)
    passage_id: UUID | None = None


class BrancheCarte(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    titre: str = Field(min_length=1, max_length=200)
    notions: list[NotionCarte] = Field(min_length=1)


class CarteContenu(BaseModel):
    """Carte mentale d'une source, telle qu'enregistrée dans ``carnet_carte`` (0057)."""

    branches: list[BrancheCarte] = Field(min_length=1)
    partiel: bool = False


class CarteRead(CarteContenu):
    source_id: UUID


class EchangePrecedent(BaseModel):
    """Tour précédent de la conversation, renvoyé par l'appareil : rien n'est gardé ici."""

    model_config = ConfigDict(extra="forbid")

    question: str = Field(max_length=500)
    reponse: str = Field(max_length=3000)
    # Passages cités : une suite comme « plus simple » porte sur eux.
    passage_ids: list[UUID] = Field(default_factory=list, max_length=20)


class QuestionCarnetCreate(BaseModel):
    """Message de l'élève à son carnet, avec la conversation récente."""

    model_config = ConfigDict(extra="forbid")

    question: str = Field(max_length=500)
    historique: list[EchangePrecedent] = Field(default_factory=list, max_length=3)

    _question = field_validator("question")(_nettoyer)


class CitationRead(BaseModel):
    numero: int
    passage_id: UUID
    source_id: UUID
    source_titre: str
    ordre: int


class ReponseCarnetRead(BaseModel):
    """Réponse tirée des sources : ``[n]`` dans le texte renvoie à ``citations``."""

    trouve: bool
    reponse: str
    citations: list[CitationRead] = Field(default_factory=list)
    # L'IA interroge l'élève : elle attend sa réponse.
    interroge: bool = False
    utilisations_restantes: int | None = None


class ExplicationErreurCreate(BaseModel):
    """Réponse donnée par l'élève à une question ratée, pour l'expliquer."""

    model_config = ConfigDict(extra="forbid")

    reponse_donnee: str = Field(default="", max_length=300)


class EntrainementCreate(BaseModel):
    """Entraînement ciblé : sur ces questions ratées, sinon sur les points faibles."""

    model_config = ConfigDict(extra="forbid")

    question_ids: list[UUID] = Field(default_factory=list, max_length=50)


class PhotoLueRead(BaseModel):
    """Texte recopié d'une photo, à relire par l'élève. Rien n'est enregistré."""

    titre: str
    texte: str
    utilisations_restantes: int


class EntrainementRead(BaseModel):
    """Nouvelles questions créées par l'IA, posées sans leurs réponses."""

    questions: list[QuestionQuizRead]
    utilisations_restantes: int
