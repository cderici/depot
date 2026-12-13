package items

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"

	"github.com/cderici/depot/internal/fold"
)

// listStore records the filter and query that List passes on. Its other
// methods are those of a nil Store and are never called here.
type listStore struct {
	Store
	filter Filter
	query  Query
}

func (s *listStore) Search(_ context.Context, q Query, f Filter, _ int) ([]Summary, error) {
	s.query, s.filter = q, f
	return nil, nil
}

func (s *listStore) Browse(_ context.Context, f Filter, _ *Cursor, _ int) ([]Summary, error) {
	s.filter = f
	return nil, nil
}

func TestListCleansFilterValues(t *testing.T) {
	for _, q := range []string{"", "lamp"} {
		st := &listStore{}
		svc := NewService(st, nil)
		_, err := svc.List(context.Background(), ListRequest{Query: q, Filter: Filter{
			Owners:     []string{"  Ada  Lovelace ", "", "Ada Lovelace", "Bora"},
			Categories: []string{"Cafe\u0301"},
			Tags:       []string{"x\u00a0 y", " "},
			Locations:  []string{"", "   "},
		}})
		if err != nil {
			t.Fatal(err)
		}
		// Empty values and repeats are left out; a list of only empty
		// values doesn't filter.
		want := Filter{Owners: []string{"Ada Lovelace", "Bora"}, Categories: []string{"Caf\u00e9"}, Tags: []string{"x y"}}
		if !reflect.DeepEqual(st.filter, want) {
			t.Errorf("query %q: the store got %+v, want %+v", q, st.filter, want)
		}
	}
}

func TestCleanValues(t *testing.T) {
	got, err := CleanValues([]string{" In  the house ", "", "Attic", "In the house", "Cafe\u0301", "attic"})
	if err != nil {
		t.Fatal(err)
	}
	// Two spellings stay two values, as everywhere else.
	if want := []string{"In the house", "Attic", "Caf\u00e9", "attic"}; !reflect.DeepEqual(got, want) {
		t.Errorf("CleanValues = %q, want %q", got, want)
	}
	if got, err := CleanValues(nil); got != nil || err != nil {
		t.Errorf("CleanValues(nil) = %q, %v", got, err)
	}
	if _, err := CleanValues([]string{"Attic", "a;b"}); err == nil || err.Error() != `contains a tab, a line break or ";"` {
		t.Errorf("CleanValues with a semicolon: %v", err)
	}
}

func TestListTakesMaxFilterValues(t *testing.T) {
	st := &listStore{}
	values := make([]string, MaxFilterValues)
	for i := range values {
		values[i] = fmt.Sprint("v", i)
	}
	if _, err := NewService(st, nil).List(context.Background(), ListRequest{Filter: Filter{Owners: values}}); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(st.filter.Owners, values) {
		t.Errorf("the store got %v", st.filter.Owners)
	}
}

func TestListRefusesBadText(t *testing.T) {
	long := strings.Repeat("a", fold.MaxValueLen+1)
	cases := []struct {
		r     ListRequest
		field string
	}{
		{ListRequest{Query: "lamp\x00"}, "q"},
		{ListRequest{Query: "lamp\x1b"}, "q"},
		{ListRequest{Query: "lamp\xff"}, "q"},
		{ListRequest{Filter: Filter{Owners: []string{"a\tb"}}}, "owner"},
		{ListRequest{Filter: Filter{Categories: []string{"a;b"}}}, "category"},
		{ListRequest{Filter: Filter{Tags: []string{"\xff"}}}, "tag"},
		{ListRequest{Filter: Filter{Locations: []string{long}}}, "location"},
		{ListRequest{Query: "lamp", Filter: Filter{Owners: []string{"a\x00"}}}, "owner"},
		{ListRequest{Filter: Filter{Tags: []string{"fine", "a\nb"}}}, "tag"},
		{ListRequest{Filter: Filter{Locations: make([]string, MaxFilterValues+1)}}, "location"},
	}
	for _, c := range cases {
		st := &listStore{}
		_, err := NewService(st, nil).List(context.Background(), c.r)
		var inv *InvalidError
		if !errors.As(err, &inv) || inv.Field != c.field {
			t.Errorf("List(%+v) = %v, want invalid %s", c.r, err, c.field)
		}
	}
}

func TestListKeepsTabsAndLineBreaksInTheQuery(t *testing.T) {
	st := &listStore{}
	if _, err := NewService(st, nil).List(context.Background(), ListRequest{Query: "red\tlamp\r\n"}); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(st.query.Words, " "); got != "red lamp" {
		t.Fatalf("words %q", got)
	}
}
