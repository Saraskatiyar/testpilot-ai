import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  createRequirement,
  deleteRequirement,
  listRequirements,
  updateRequirement,
} from "../services/requirements";
import { validateRequirement } from "../utils/validation";

const EMPTY_FORM = { title: "", description: "" };

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export default function RequirementsPage() {
  const [requirements, setRequirements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");

  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const data = await listRequirements();
        if (active) setRequirements(data);
      } catch (err) {
        if (active) setListError(err.message ?? "Failed to load requirements.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  const isEditing = Boolean(editingId);

  function resetForm() {
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError("");
    setEditingId(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    const { errors, cleanTitle, cleanDescription, isValid } =
      validateRequirement(form);

    setFieldErrors(errors);
    if (!isValid) return;

    setSaving(true);

    try {
      if (editingId) {
        const updated = await updateRequirement(editingId, {
          title: cleanTitle,
          description: cleanDescription,
        });
        setRequirements((prev) =>
          prev.map((item) => (item.id === editingId ? updated : item))
        );
      } else {
        const created = await createRequirement({
          title: cleanTitle,
          description: cleanDescription,
        });
        setRequirements((prev) => [created, ...prev]);
      }

      resetForm();
    } catch (err) {
      setFormError(err.message ?? "Failed to save requirement.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(requirement) {
    setEditingId(requirement.id);
    setForm({
      title: requirement.title,
      description: requirement.description,
    });
    setFieldErrors({});
    setFormError("");
  }

  async function handleDelete(requirement) {
    const confirmed = window.confirm(
      `Delete requirement "${requirement.title}"? Its test cases will also be deleted.`
    );
    if (!confirmed) return;

    setDeletingId(requirement.id);
    setListError("");

    try {
      await deleteRequirement(requirement.id);
      setRequirements((prev) =>
        prev.filter((item) => item.id !== requirement.id)
      );
      if (editingId === requirement.id) resetForm();
    } catch (err) {
      setListError(err.message ?? "Failed to delete requirement.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Requirements</h1>
          <p className="muted">
            Capture software requirements. AI analysis and test generation
            arrive in the next phases.
          </p>
        </div>
      </header>

      {listError && <div className="alert alert-error">{listError}</div>}

      <div className="requirements-layout">
        <section className="panel form-panel">
          <h2>{isEditing ? "Edit requirement" : "New requirement"}</h2>

          {formError && <div className="alert alert-error">{formError}</div>}

          <form className="form" onSubmit={handleSubmit} noValidate>
            <label className="field">
              <span>Title</span>
              <input
                type="text"
                value={form.title}
                maxLength={200}
                placeholder="e.g. User login with valid credentials"
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, title: event.target.value }))
                }
              />
              {fieldErrors.title && (
                <span className="field-error">{fieldErrors.title}</span>
              )}
            </label>

            <label className="field">
              <span>Description</span>
              <textarea
                value={form.description}
                maxLength={5000}
                placeholder="Describe the expected behaviour, rules and constraints…"
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    description: event.target.value,
                  }))
                }
              />
              {fieldErrors.description && (
                <span className="field-error">{fieldErrors.description}</span>
              )}
            </label>

            <div className="form-actions">
              <button
                className="btn btn-primary"
                type="submit"
                disabled={saving}
              >
                {saving
                  ? "Saving…"
                  : isEditing
                    ? "Save changes"
                    : "Add requirement"}
              </button>

              {isEditing && (
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={resetForm}
                  disabled={saving}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="requirement-list">
          {loading ? (
            <div className="empty-state">Loading requirements…</div>
          ) : requirements.length === 0 ? (
            <div className="empty-state">
              <strong>No requirements yet</strong>
              Add your first requirement using the form.
            </div>
          ) : (
            requirements.map((requirement) => (
              <article className="requirement-card" key={requirement.id}>
                <div className="requirement-head">
                  <h3 className="requirement-title">
                    <Link to={`/requirements/${requirement.id}`}>
                      {requirement.title}
                    </Link>
                  </h3>
                  <span
                    className={`badge badge-${requirement.status ?? "draft"}`}
                  >
                    {requirement.status ?? "draft"}
                  </span>
                </div>

                <p className="requirement-desc">{requirement.description}</p>

                <div className="requirement-meta">
                  <span>Created {formatDate(requirement.created_at)}</span>
                  {requirement.updated_at &&
                    requirement.updated_at !== requirement.created_at && (
                      <span>Updated {formatDate(requirement.updated_at)}</span>
                    )}
                </div>

                <div className="requirement-actions">
                  <Link
                    className="btn btn-ghost btn-sm"
                    to={`/requirements/${requirement.id}`}
                  >
                    View
                  </Link>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    onClick={() => startEdit(requirement)}
                  >
                    Edit
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    type="button"
                    onClick={() => handleDelete(requirement)}
                    disabled={deletingId === requirement.id}
                  >
                    {deletingId === requirement.id
                      ? "Deleting…"
                      : "Delete"}
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
